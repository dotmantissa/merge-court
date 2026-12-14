import "server-only";

import {
  canOverride,
  createCheckRun,
  getCurrentHeadSha,
  getLinkedIssues,
  getPullRequest,
  getRepositoryPermission,
  listOpenPullRequests,
  splitRepository,
  updateCheckRun,
  upsertStickyComment,
  type PullRequestRecord,
} from "@/lib/github-app";
import {
  clearReviewAdjudicationTx,
  completeJob,
  enqueueJob,
  extendJobLease,
  failJob,
  getInstallation,
  getLatestReviewForPullHead,
  getPullState,
  getReviewById,
  markDelivery,
  markReviewSkipped,
  recordOverride,
  resetReviewForRetry,
  retryJob,
  saveReviewResult,
  setPullCheckRun,
  setPullComment,
  setPullReview,
  setReviewChainProgress,
  setReviewCheckRun,
  setReviewComment,
  setReviewRunning,
  setReviewStatus,
  supersedeReviews,
  upsertPullState,
  upsertReview,
} from "@/lib/github-app-db";
import {
  GITHUB_MAX_LINKED_ISSUES,
  GITHUB_OVERRIDE_LABEL,
  publicAppUrl,
} from "@/lib/env";
import {
  adjudicateFiledReview,
  ensureReviewFiled,
  getReview,
  mapChainIssues,
  waitForReviewRuling,
  type ChainReview,
} from "@/lib/review-chain";
import {
  renderCheckRun,
  renderStickyComment,
} from "@/lib/review-renderer";
import {
  evaluateReviewEligibility,
  isTransientWorkerError,
  reviewNeedsResumeAfterOverride,
  reviewOutcome,
  retryDelaySeconds,
  terminalFailureDisposition,
  type ReviewEligibility,
} from "@/lib/review-workflow";
import type {
  CheckRunInput,
  GitHubReview,
  ReviewJob,
} from "@/lib/types";

const MAX_JOB_ATTEMPTS = 6;

export async function processReviewJob(job: ReviewJob): Promise<void> {
  const installation = await getInstallation(job.installationId);
  if (!installation || installation.suspendedAt) return;
  if (job.kind === "installation_scan") {
    await processInstallationScan(job);
    return;
  }
  if (job.kind === "override") {
    await processOverride(job);
    return;
  }
  if (job.kind === "retry") {
    if (!(await actorCanMaintain(job))) return;
    const review = await getLatestReviewForPullHead(
      job.repoId,
      job.prNumber,
      job.headSha,
    );
    if (review) await resetReviewForRetry(review.id);
    await runPullRequestReview(job, { force: true });
    return;
  }
  await runPullRequestReview(job);
}

export type ClaimedJobResult =
  | { status: "completed" }
  | { status: "retrying"; error: string; delaySeconds: number }
  | { status: "failed"; error: string };

export async function runClaimedJob(job: ReviewJob): Promise<ClaimedJobResult> {
  try {
    await processReviewJob(job);
    await completeJob(job.id);
    if (job.deliveryId) await markDelivery(job.deliveryId, "completed");
    return { status: "completed" };
  } catch (error) {
    const message = errorMessage(error);
    if (jobMayRetry(job, error)) {
      const delaySeconds = retryDelaySeconds(job.attempts);
      await retryJob(job.id, message, delaySeconds);
      if (job.deliveryId) {
        await markDelivery(job.deliveryId, "retrying", message);
      }
      return { status: "retrying", error: message, delaySeconds };
    }
    await failJob(job.id, message);
    if (job.deliveryId) await markDelivery(job.deliveryId, "failed", message);
    await finalizeFailedJob(job, error).catch((publishError) => {
      console.error("Could not publish the terminal review failure", publishError);
    });
    return { status: "failed", error: message };
  }
}

export async function finalizeFailedJob(
  job: ReviewJob,
  error: unknown,
): Promise<void> {
  if (job.prNumber <= 0) return;
  const review = await getLatestReviewForPullHead(
    job.repoId,
    job.prNumber,
    job.headSha,
  );
  if (!review) return;
  const disposition = terminalFailureDisposition(review);
  if (disposition === "none") return;
  const message = errorMessage(error);
  const failed =
    disposition === "action_required"
      ? await setReviewStatus(review.id, "action_required", message)
      : review;
  try {
    const pull = await fetchPull(job);
    if (pull.headSha.toLowerCase() === job.headSha.toLowerCase()) {
      await publishReview(failed, pull, true);
    }
  } catch (publishError) {
    console.error("Could not publish the terminal review failure", publishError);
  }
}

export function jobMayRetry(job: ReviewJob, error: unknown): boolean {
  if (job.attempts >= MAX_JOB_ATTEMPTS) return false;
  if (isTransientWorkerError(error)) return true;
  const message = errorMessage(error);
  return !/\[EXPECTED\]|unexpected status|without returning issue|invalid review identifier|not configured/i.test(
    message,
  );
}

async function processInstallationScan(job: ReviewJob): Promise<void> {
  const { owner, repo } = splitRepository(job.repo);
  const pulls = await listOpenPullRequests(job.installationId, owner, repo);
  for (const pull of pulls) {
    if (pull.draft) continue;
    await enqueueJob({
      kind: "review",
      installationId: job.installationId,
      repoId: job.repoId,
      repo: job.repo,
      prNumber: pull.number,
      prUrl: pull.url,
      headSha: pull.headSha.toLowerCase(),
      action: "installation_scan",
      payload: { source: "installation_scan" },
    });
  }
}

async function processOverride(job: ReviewJob): Promise<void> {
  if (!(await actorCanMaintain(job))) return;
  const applying = job.action === "labeled";
  const pull = await fetchPull(job);
  if (
    pull.headSha.toLowerCase() !== job.headSha.toLowerCase() ||
    pull.state !== "open" ||
    pull.merged
  ) {
    return;
  }
  const repo = job.repo;
  const linkedIssues = await getLinkedIssues(
    job.installationId,
    splitRepository(repo).owner,
    splitRepository(repo).repo,
    pull.number,
  );
  const eligibility = evaluateReviewEligibility({
    jobHeadSha: job.headSha,
    pull,
    linkedIssues,
    maxIssues: GITHUB_MAX_LINKED_ISSUES,
  });
  if (eligibility.kind === "superseded") return;

  let review = await upsertReview({
    installationId: job.installationId,
    repoId: job.repoId,
    repo,
    prNumber: pull.number,
    prUrl: pull.url,
    headSha: pull.headSha,
    issueUrls: eligibility.issueUrls,
    issueDigest: eligibility.issueDigest,
    contributor: pull.contributor,
  });
  for (const old of await supersedeReviews({
    repoId: job.repoId,
    prNumber: pull.number,
    headSha: pull.headSha,
    issueDigest: eligibility.issueDigest,
    keepId: review.id,
  })) {
    await neutralizeCheck(old);
  }
  await upsertPullState({
    installationId: job.installationId,
    repoId: job.repoId,
    repo,
    prNumber: pull.number,
    prUrl: pull.url,
    headSha: pull.headSha,
  });
  await setPullReview(job.repoId, pull.number, review.id);

  const actor = job.actorLogin ?? "unknown";
  const reason = applying
    ? `Maintainer label ${GITHUB_OVERRIDE_LABEL} added by @${actor}`
    : `Maintainer label ${GITHUB_OVERRIDE_LABEL} removed by @${actor}`;
  await recordOverride({
    reviewId: review.id,
    repoId: job.repoId,
    prNumber: pull.number,
    headSha: pull.headSha,
    actorLogin: actor,
    actorId: numericPayload(job.payload.actorId),
    action: applying ? "applied" : "removed",
    reason,
    override: applying,
  });

  if (applying) {
    review = (await setReviewStatus(review.id, "overridden", null)) ?? review;
    await publishReview(review, pull, true);
    return;
  }

  review = (await getReviewById(review.id)) ?? review;
  if (reviewNeedsResumeAfterOverride(review)) {
    await resetReviewForRetry(review.id);
    await runPullRequestReview(job, { force: true });
    return;
  }
  if (review.chainReviewId && review.passed !== null) {
    review = await setReviewStatus(
      review.id,
      review.passed ? "passed" : "failed",
      null,
    );
  }
  await publishReview(review, pull, true);
}

async function runPullRequestReview(
  job: ReviewJob,
  options: { force?: boolean } = {},
): Promise<void> {
  const pull = await fetchPull(job);
  const { owner, repo } = splitRepository(job.repo);
  const linkedIssues = await getLinkedIssues(
    job.installationId,
    owner,
    repo,
    pull.number,
  );
  const eligibility = evaluateReviewEligibility({
    jobHeadSha: job.headSha,
    pull,
    linkedIssues,
    maxIssues: GITHUB_MAX_LINKED_ISSUES,
  });

  if (eligibility.kind === "superseded") {
    await handleSuperseded(job, pull, eligibility);
    return;
  }

  await upsertPullState({
    installationId: job.installationId,
    repoId: job.repoId,
    repo: job.repo,
    prNumber: pull.number,
    prUrl: pull.url,
    headSha: pull.headSha,
  });
  let review = await upsertReview({
    installationId: job.installationId,
    repoId: job.repoId,
    repo: job.repo,
    prNumber: pull.number,
    prUrl: pull.url,
    headSha: pull.headSha,
    issueUrls: eligibility.issueUrls,
    issueDigest: eligibility.issueDigest,
    contributor: pull.contributor,
  });
  await setPullReview(job.repoId, pull.number, review.id);
  const superseded = await supersedeReviews({
    repoId: job.repoId,
    prNumber: pull.number,
    headSha: pull.headSha,
    issueDigest: eligibility.issueDigest,
    keepId: review.id,
  });
  for (const old of superseded) {
    await neutralizeCheck(old);
  }

  if (eligibility.kind === "skip") {
    review = await markReviewSkipped({
      id: review.id,
      summary: eligibility.summary,
      evidence: {
        reason: eligibility.reason,
        linked_issues: eligibility.issues.map((issue) => ({
          number: issue.number,
          url: issue.url,
          state: issue.state,
        })),
      },
    });
    await publishReview(review, pull, true);
    return;
  }

  if (!options.force && isFinishedStatus(review.status)) {
    await publishReview(review, pull, review.status !== "superseded");
    return;
  }

  const checkRun = await startCheckRun(review, pull);
  await setReviewRunning(review.id, checkRun.id);
  await setPullCheckRun(job.repoId, pull.number, checkRun.id);
  review = (await getReviewById(review.id)) ?? review;
  await publishReview(review, pull, true);

  await extendJobLease(job.id, 600);
  const filed = await ensureReviewFiled({
    installationId: job.installationId,
    repoId: job.repoId,
    prUrl: pull.url,
    headSha: pull.headSha,
    issueUrls: eligibility.issueUrls,
  });
  review = await setReviewChainProgress({
    id: review.id,
    chainReviewId: filed.chainReviewId,
    filingTx: filed.filingTx,
    status: "running",
  });

  let chainReview: ChainReview = filed.review;
  if (chainReview.status !== "ruled") {
    let adjudicationTx =
      (review.adjudicationTx as `0x${string}` | null) ?? null;
    if (!adjudicationTx) {
      await extendJobLease(job.id, 600);
      const adjudicated = await adjudicateFiledReview(filed.chainReviewId);
      chainReview = adjudicated.review;
      adjudicationTx = adjudicated.adjudicationTx;
      if (adjudicationTx) {
        review = await setReviewChainProgress({
          id: review.id,
          adjudicationTx,
          status: "running",
        });
      }
    }
    if (chainReview.status !== "ruled") {
      if (!adjudicationTx) {
        throw new Error("The GenLayer adjudication did not return a transaction hash");
      }
      try {
        chainReview = await waitForReviewRuling(
          filed.chainReviewId,
          adjudicationTx,
          {
            onWait: async () => {
              await extendJobLease(job.id, 300);
            },
          },
        );
      } catch (error) {
        const latest = await findChainReview(filed.chainReviewId);
        if (!latest || latest.status === "filed") {
          await clearReviewAdjudicationTx(review.id);
        }
        throw error;
      }
    }
  }

  const issues = mapChainIssues(chainReview.issues ?? []);
  if (issues.length === 0) {
    throw new Error("GenLayer ruled without returning issue results");
  }
  const outcome = reviewOutcome(issues);
  const passed = chainReview.passed === true && outcome.passed;
  review = await saveReviewResult({
    id: review.id,
    status: passed ? "passed" : "failed",
    passed,
    confidence: Number(chainReview.confidence ?? outcome.confidence),
    contributor: chainReview.contributor || pull.contributor,
    summary: chainReview.summary?.trim() || outcome.summary,
    findings:
      chainReview.findings && chainReview.findings.length > 0
        ? chainReview.findings
        : outcome.findings,
    issues,
    evidence: chainReview.evidence ?? {},
    evidenceDigest: chainReview.evidence_digest ?? "",
    chainReviewId: filed.chainReviewId,
    filingTx: filed.filingTx ?? review.filingTx,
    adjudicationTx: review.adjudicationTx,
  });

  const pullState = await getPullState(job.repoId, pull.number);
  if (pullState?.overrideActor) {
    review = await setReviewStatus(review.id, "overridden", null);
  }
  const currentHead = await getCurrentHeadSha(
    job.installationId,
    owner,
    repo,
    pull.number,
  );
  await publishReview(
    review,
    pull,
    currentHead.toLowerCase() === pull.headSha.toLowerCase(),
  );
}

async function handleSuperseded(
  job: ReviewJob,
  pull: PullRequestRecord,
  eligibility: Extract<ReviewEligibility, { kind: "superseded" }>,
): Promise<void> {
  const review = await getLatestReviewForPullHead(
    job.repoId,
    job.prNumber,
    job.headSha,
  );
  if (!review) return;
  const next = await setReviewStatus(review.id, "superseded", eligibility.summary);
  const isCurrent = pull.headSha.toLowerCase() === job.headSha.toLowerCase();
  await publishReview(next, pull, isCurrent);
  if (isCurrent) await setPullReview(job.repoId, pull.number, review.id);
}

async function startCheckRun(
  review: GitHubReview,
  pull: PullRequestRecord,
): Promise<{ id: number; htmlUrl: string }> {
  const input = renderCheckRun(review, reviewUrl(review.id));
  if (review.checkRunId) {
    try {
      return await updateCheckRun(
        review.installationId,
        splitRepository(pull.repo).owner,
        splitRepository(pull.repo).repo,
        review.checkRunId,
        input,
      );
    } catch (error) {
      if (!isNotFound(error)) throw error;
    }
  }
  return createCheckRun(
    review.installationId,
    splitRepository(pull.repo).owner,
    splitRepository(pull.repo).repo,
    pull.headSha,
    input,
  );
}

async function publishReview(
  review: GitHubReview,
  pull: PullRequestRecord,
  includeComment: boolean,
): Promise<GitHubReview> {
  const { owner, repo } = splitRepository(review.repo);
  const input: CheckRunInput = renderCheckRun(review, reviewUrl(review.id));
  let checkRunId = review.checkRunId;
  if (checkRunId) {
    try {
      await updateCheckRun(
        review.installationId,
        owner,
        repo,
        checkRunId,
        input,
      );
    } catch (error) {
      if (!isNotFound(error)) throw error;
      checkRunId = null;
    }
  }
  if (!checkRunId) {
    const created = await createCheckRun(
      review.installationId,
      owner,
      repo,
      review.headSha,
      input,
    );
    checkRunId = created.id;
  }
  await setReviewCheckRun(review.id, checkRunId);
  if (pull.headSha.toLowerCase() === review.headSha.toLowerCase()) {
    await setPullCheckRun(review.repoId, review.prNumber, checkRunId);
  }
  if (!includeComment) return review;
  const pullState = await getPullState(review.repoId, review.prNumber);
  const commentId = await upsertStickyComment({
    installationId: review.installationId,
    owner,
    repo,
    prNumber: review.prNumber,
    commentId: pullState?.stickyCommentId ?? review.stickyCommentId,
    body: renderStickyComment(review),
  });
  await setReviewComment(review.id, commentId);
  if (pull.headSha.toLowerCase() === review.headSha.toLowerCase()) {
    await setPullComment(review.repoId, review.prNumber, commentId);
  }
  return (await getReviewById(review.id)) ?? { ...review, checkRunId, stickyCommentId: commentId };
}

async function neutralizeCheck(review: GitHubReview): Promise<void> {
  if (!review.checkRunId) return;
  try {
    const { owner, repo } = splitRepository(review.repo);
    await updateCheckRun(
      review.installationId,
      owner,
      repo,
      review.checkRunId,
      renderCheckRun(review, reviewUrl(review.id)),
    );
  } catch (error) {
    if (!isNotFound(error)) throw error;
  }
}

async function actorCanMaintain(job: ReviewJob): Promise<boolean> {
  if (!job.actorLogin) return false;
  const { owner, repo } = splitRepository(job.repo);
  try {
    const permission = await getRepositoryPermission(
      job.installationId,
      owner,
      repo,
      job.actorLogin,
    );
    return canOverride(permission);
  } catch (error) {
    if (isNotFound(error)) return false;
    throw error;
  }
}

async function fetchPull(job: ReviewJob): Promise<PullRequestRecord> {
  const { owner, repo } = splitRepository(job.repo);
  return getPullRequest(job.installationId, owner, repo, job.prNumber);
}

function isFinishedStatus(status: GitHubReview["status"]): boolean {
  return [
    "passed",
    "failed",
    "skipped",
    "overridden",
    "superseded",
    "cancelled",
  ].includes(status);
}

function reviewUrl(reviewId: string): string {
  return `${publicAppUrl()}/reviews/${reviewId}`;
}

function numericPayload(value: unknown): number | null {
  return typeof value === "number" && Number.isSafeInteger(value) ? value : null;
}

function errorMessage(error: unknown): string {
  return (error instanceof Error ? error.message : String(error)).slice(0, 2000);
}

function isNotFound(error: unknown): boolean {
  return (
    error !== null &&
    error !== undefined &&
    typeof error === "object" &&
    "status" in error &&
    (error as { status?: number }).status === 404
  );
}

async function findChainReview(reviewId: number): Promise<ChainReview | null> {
  try {
    return await getReview(reviewId);
  } catch {
    return null;
  }
}
