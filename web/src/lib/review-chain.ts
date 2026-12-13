import "server-only";

import { createHash } from "node:crypto";

import {
  readCourt,
  transactionState,
  waitAccepted,
  writeCourt,
} from "@/lib/chain";
import { contractAddress } from "@/lib/env";
import {
  isDecidedReviewTransaction,
  reviewFailureMessage,
  type ReviewTransaction,
} from "@/lib/review-transaction";
import type {
  ReviewIssueResult,
  Verdict,
} from "@/lib/types";

export type ChainReview = {
  exists?: boolean;
  review_id?: number | string;
  request_ref?: string;
  pr_url?: string;
  repo?: string;
  head_sha?: string;
  issue_urls?: string[];
  status?: string;
  passed?: boolean;
  confidence?: number | string;
  contributor?: string;
  summary?: string;
  findings?: string[];
  issues?: Array<{
    issue_url: string;
    number: number;
    verdict: Verdict;
    confidence: number | string;
    issue_fit: number | string;
    code_quality: number | string;
    tests: number | string;
    originality: number | string;
    engagement: number | string;
    reason_code: string;
    duplicate_of: string;
    summary: string;
    findings: string[];
  }>;
  evidence?: Record<string, unknown>;
  evidence_digest?: string;
  filed_at?: number | string;
  ruled_at?: number | string;
};

export type ReviewChainResult = {
  chainReviewId: number;
  filingTx: `0x${string}` | null;
  adjudicationTx: `0x${string}` | null;
  review: ChainReview;
  issues: ReviewIssueResult[];
};

export type FiledReview = {
  chainReviewId: number;
  filingTx: `0x${string}` | null;
  review: ChainReview;
};

export type AdjudicatedReview = {
  adjudicationTx: `0x${string}` | null;
  review: ChainReview;
};

export function reviewRequestRef(input: {
  installationId: number;
  repoId: number;
  prUrl: string;
  headSha: string;
  issueUrls: string[];
}): string {
  return createHash("sha256")
    .update(
      [
        input.installationId,
        input.repoId,
        input.prUrl,
        input.headSha,
        JSON.stringify(input.issueUrls),
      ].join(":"),
    )
    .digest("hex");
}

export async function reviewsForPull(prUrl: string): Promise<ChainReview[]> {
  const reviews = await readCourt<ChainReview[]>("get_pr_reviews", [prUrl, 0, 50]);
  return Array.isArray(reviews) ? reviews : [];
}

export async function getReview(reviewId: number): Promise<ChainReview | null> {
  const review = await readCourt<ChainReview>("get_review", [reviewId]);
  return review?.exists === false ? null : review;
}

export async function findReviewForHeadIssues(input: {
  prUrl: string;
  headSha: string;
  issueUrls: string[];
}): Promise<ChainReview | null> {
  const expectedIssues = normalizeIssueUrls(input.issueUrls);
  const reviews = await reviewsForPull(input.prUrl);
  return (
    reviews.find(
      (review) =>
        review.head_sha === input.headSha &&
        sameIssueSet(review.issue_urls ?? [], expectedIssues),
    ) ?? null
  );
}

export async function ensureReviewFiled(input: {
  installationId: number;
  repoId: number;
  prUrl: string;
  headSha: string;
  issueUrls: string[];
}): Promise<FiledReview> {
  const address = contractAddress();
  let chainReview = await findReviewForHeadIssues(input);

  let filingTx: `0x${string}` | null = null;
  if (!chainReview) {
    filingTx = await writeCourt(
      "file_review",
      [
        reviewRequestRef(input),
        input.prUrl,
        input.headSha,
        JSON.stringify(input.issueUrls),
      ],
      address,
    );
    await waitAccepted(filingTx);
    chainReview = await findReviewForHeadIssues(input);
    if (!chainReview?.review_id) {
      throw new Error("The filed review could not be located on GenLayer");
    }
  }

  const chainReviewId = Number(chainReview.review_id);
  if (!Number.isSafeInteger(chainReviewId) || chainReviewId <= 0) {
    throw new Error("GenLayer returned an invalid review identifier");
  }

  return { chainReviewId, filingTx, review: chainReview };
}

export async function adjudicateFiledReview(
  reviewId: number,
): Promise<AdjudicatedReview> {
  const address = contractAddress();
  const existing = await getReview(reviewId);
  if (!existing) throw new Error("The filed review no longer exists on GenLayer");
  if (existing.status === "ruled") {
    return { adjudicationTx: null, review: existing };
  }
  if (existing.status !== "filed") {
    throw new Error(
      `The GenLayer review has an unexpected status: ${existing.status ?? "unknown"}`,
    );
  }
  const adjudicationTx = await writeCourt("adjudicate_review", [reviewId], address);
  await waitAccepted(adjudicationTx);
  return { adjudicationTx, review: (await getReview(reviewId)) ?? existing };
}

export async function fileAndAdjudicateReview(input: {
  installationId: number;
  repoId: number;
  prUrl: string;
  headSha: string;
  issueUrls: string[];
}): Promise<ReviewChainResult> {
  const filed = await ensureReviewFiled(input);
  if (filed.review.status === "ruled") {
    return {
      chainReviewId: filed.chainReviewId,
      filingTx: filed.filingTx,
      adjudicationTx: null,
      review: filed.review,
      issues: mapChainIssues(filed.review.issues ?? []),
    };
  }
  if (!filed.filingTx) {
    throw new Error("The review was already filed without a filing transaction");
  }
  const adjudicated = await adjudicateFiledReview(filed.chainReviewId);
  if (!adjudicated.adjudicationTx) {
    return {
      chainReviewId: filed.chainReviewId,
      filingTx: filed.filingTx,
      adjudicationTx: null,
      review: adjudicated.review,
      issues: mapChainIssues(adjudicated.review.issues ?? []),
    };
  }
  const review = await waitForReviewRuling(
    filed.chainReviewId,
    adjudicated.adjudicationTx,
  );
  return {
    chainReviewId: filed.chainReviewId,
    filingTx: filed.filingTx,
    adjudicationTx: adjudicated.adjudicationTx,
    review,
    issues: mapChainIssues(review.issues ?? []),
  };
}

export async function waitForReviewRuling(
  reviewId: number,
  transactionHash: `0x${string}`,
  options: {
    timeoutMs?: number;
    intervalMs?: number;
    onWait?: () => Promise<void>;
  } = {},
): Promise<ChainReview> {
  const deadline = Date.now() + (options.timeoutMs ?? 15 * 60 * 1000);
  const intervalMs = options.intervalMs ?? 5_000;
  while (Date.now() < deadline) {
    const state = (await transactionState(transactionHash)) as ReviewTransaction;
    if (isDecidedReviewTransaction(state)) {
      if (
        state.txExecutionResultName === "FINISHED_WITH_ERROR" ||
        ["CANCELED", "UNDETERMINED", "VALIDATORS_TIMEOUT", "LEADER_TIMEOUT"].includes(
          String(state.statusName ?? ""),
        )
      ) {
        throw new Error(reviewFailureMessage(state));
      }
      const review = await getReview(reviewId);
      if (!review || review.status !== "ruled") {
        throw new Error("The review transaction finished without recording a ruling");
      }
      return review;
    }
    if (options.onWait) await options.onWait();
    await sleep(intervalMs);
  }
  throw new Error("The GenLayer review did not settle before the polling deadline");
}

export function sameIssueSet(left: string[], right: string[]): boolean {
  const normalizedLeft = normalizeIssueUrls(left);
  const normalizedRight = normalizeIssueUrls(right);
  return (
    normalizedLeft.length === normalizedRight.length &&
    normalizedLeft.every((url, index) => url === normalizedRight[index])
  );
}

export function normalizeIssueUrls(issueUrls: string[]): string[] {
  return [...new Set(issueUrls.map((url) => url.trim().toLowerCase().replace(/\/+$/, "")))]
    .filter(Boolean)
    .sort();
}

export function mapChainIssues(
  issues: NonNullable<ChainReview["issues"]>,
): ReviewIssueResult[] {
  return issues.map((issue) => ({
    issueUrl: issue.issue_url,
    number: Number(issue.number),
    verdict: issue.verdict,
    confidence: Number(issue.confidence),
    issueFit: Number(issue.issue_fit),
    codeQuality: Number(issue.code_quality),
    tests: Number(issue.tests),
    originality: Number(issue.originality),
    engagement: Number(issue.engagement),
    reasonCode: issue.reason_code,
    duplicateOf: issue.duplicate_of,
    summary: issue.summary,
    findings: Array.isArray(issue.findings) ? issue.findings : [],
  }));
}

function sleep(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}
