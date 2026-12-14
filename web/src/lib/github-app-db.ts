import "server-only";

import { db, ensureDb } from "@/lib/db-core";
import type {
  GitHubInstallation,
  GitHubReview,
  ReviewIssueResult,
  ReviewJob,
  ReviewJobKind,
  ReviewStatus,
  WebhookDelivery,
} from "@/lib/types";

type InstallationRow = {
  installation_id: string;
  account_id: string;
  account_login: string;
  account_type: string;
  repository_selection: string;
  suspended_at: Date | null;
  created_at: Date;
  updated_at: Date;
};

type ReviewRow = {
  id: string;
  installation_id: string;
  repo_id: string;
  repo: string;
  pr_number: number;
  pr_url: string;
  head_sha: string;
  issue_urls: string[];
  issue_digest: string;
  status: ReviewStatus;
  passed: boolean | null;
  confidence: number;
  contributor: string;
  summary: string;
  findings: string[];
  issues: ReviewIssueResult[];
  evidence: Record<string, unknown>;
  evidence_digest: string;
  check_run_id: string | null;
  sticky_comment_id: string | null;
  chain_review_id: string | null;
  filing_tx: string | null;
  adjudication_tx: string | null;
  override_actor: string | null;
  override_at: Date | null;
  error: string | null;
  created_at: Date;
  updated_at: Date;
};

type JobRow = {
  id: string;
  delivery_id: string | null;
  kind: ReviewJobKind;
  installation_id: string;
  repo_id: string;
  repo: string;
  pr_number: number;
  pr_url: string;
  head_sha: string;
  action: string;
  actor_login: string | null;
  payload: Record<string, unknown>;
  status: ReviewJob["status"];
  attempts: number;
  available_at: Date;
  lease_until: Date | null;
  last_error: string | null;
  created_at: Date;
  updated_at: Date;
};

type PullStateRow = {
  repo_id: string;
  pr_number: number;
  installation_id: string;
  repo: string;
  pr_url: string;
  current_head_sha: string;
  current_review_id: string | null;
  check_run_id: string | null;
  sticky_comment_id: string | null;
  override_actor: string | null;
  override_at: Date | null;
  override_reason: string | null;
  updated_at: Date;
};

function number(value: string | null): number | null {
  return value === null ? null : Number(value);
}

function iso(value: Date | null): string | null {
  return value ? value.toISOString() : null;
}

export function mapInstallation(row: InstallationRow): GitHubInstallation {
  return {
    installationId: Number(row.installation_id),
    accountId: Number(row.account_id),
    accountLogin: row.account_login,
    accountType: row.account_type,
    repositorySelection: row.repository_selection,
    suspendedAt: iso(row.suspended_at),
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };
}

export function mapReview(row: ReviewRow): GitHubReview {
  return {
    id: row.id,
    installationId: Number(row.installation_id),
    repoId: Number(row.repo_id),
    repo: row.repo,
    prNumber: row.pr_number,
    prUrl: row.pr_url,
    headSha: row.head_sha,
    issueUrls: Array.isArray(row.issue_urls) ? row.issue_urls : [],
    issueDigest: row.issue_digest,
    status: row.status,
    passed: row.passed,
    confidence: row.confidence,
    contributor: row.contributor,
    summary: row.summary,
    findings: Array.isArray(row.findings) ? row.findings : [],
    issues: Array.isArray(row.issues) ? row.issues : [],
    evidence: row.evidence ?? {},
    evidenceDigest: row.evidence_digest,
    checkRunId: number(row.check_run_id),
    stickyCommentId: number(row.sticky_comment_id),
    chainReviewId: number(row.chain_review_id),
    filingTx: row.filing_tx,
    adjudicationTx: row.adjudication_tx,
    overrideActor: row.override_actor,
    overrideAt: iso(row.override_at),
    error: row.error,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };
}

export function mapJob(row: JobRow): ReviewJob {
  return {
    id: row.id,
    deliveryId: row.delivery_id,
    kind: row.kind,
    installationId: Number(row.installation_id),
    repoId: Number(row.repo_id),
    repo: row.repo,
    prNumber: row.pr_number,
    prUrl: row.pr_url,
    headSha: row.head_sha,
    action: row.action,
    actorLogin: row.actor_login,
    payload: row.payload ?? {},
    status: row.status,
    attempts: row.attempts,
    availableAt: row.available_at.toISOString(),
    leaseUntil: iso(row.lease_until),
    lastError: row.last_error,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };
}

export function mapPullState(row: PullStateRow) {
  return {
    repoId: Number(row.repo_id),
    prNumber: row.pr_number,
    installationId: Number(row.installation_id),
    repo: row.repo,
    prUrl: row.pr_url,
    currentHeadSha: row.current_head_sha,
    currentReviewId: row.current_review_id,
    checkRunId: number(row.check_run_id),
    stickyCommentId: number(row.sticky_comment_id),
    overrideActor: row.override_actor,
    overrideAt: iso(row.override_at),
    overrideReason: row.override_reason,
    updatedAt: row.updated_at.toISOString(),
  };
}

export async function upsertInstallation(input: {
  installationId: number;
  accountId: number;
  accountLogin: string;
  accountType: string;
  repositorySelection: string;
  suspendedAt?: Date | null;
}): Promise<GitHubInstallation> {
  await ensureDb();
  const result = await db().query<InstallationRow>(
    `
      INSERT INTO github_installations (
        installation_id, account_id, account_login, account_type,
        repository_selection, suspended_at
      )
      VALUES ($1, $2, $3, $4, $5, $6)
      ON CONFLICT (installation_id)
      DO UPDATE SET
        account_id = EXCLUDED.account_id,
        account_login = EXCLUDED.account_login,
        account_type = EXCLUDED.account_type,
        repository_selection = EXCLUDED.repository_selection,
        suspended_at = CASE
          WHEN $7 THEN EXCLUDED.suspended_at
          ELSE github_installations.suspended_at
        END,
        updated_at = now()
      RETURNING *
    `,
    [
      input.installationId,
      input.accountId,
      input.accountLogin,
      input.accountType,
      input.repositorySelection,
      input.suspendedAt ?? null,
      input.suspendedAt !== undefined,
    ],
  );
  return mapInstallation(result.rows[0]);
}

export async function getInstallation(
  installationId: number,
): Promise<GitHubInstallation | null> {
  await ensureDb();
  const result = await db().query<InstallationRow>(
    "SELECT * FROM github_installations WHERE installation_id = $1 LIMIT 1",
    [installationId],
  );
  return result.rows[0] ? mapInstallation(result.rows[0]) : null;
}

export async function recordDeliveryAndEnqueueJob(input: {
  deliveryId: string;
  event: string;
  action: string;
  installationId: number;
  repoId: number;
  repo: string;
  prNumber: number;
  prUrl: string;
  headSha: string;
  actorLogin?: string | null;
  kind?: ReviewJobKind;
  payload?: Record<string, unknown>;
}): Promise<{ duplicate: boolean; jobId: string | null }> {
  await ensureDb();
  const client = await db().connect();
  try {
    await client.query("BEGIN");
    const delivery = await client.query<{ delivery_id: string }>(
      `
        INSERT INTO github_webhook_deliveries (
          delivery_id, event, action, installation_id, status
        )
        VALUES ($1, $2, $3, $4, 'queued')
        ON CONFLICT (delivery_id) DO NOTHING
        RETURNING delivery_id
      `,
      [input.deliveryId, input.event, input.action, input.installationId],
    );
    if (!delivery.rows[0]) {
      await client.query("ROLLBACK");
      return { duplicate: true, jobId: null };
    }
    const job = await client.query<{ id: string }>(
      `
        INSERT INTO review_jobs (
          delivery_id, kind, installation_id, repo_id, repo, pr_number,
          pr_url, head_sha, action, actor_login, payload
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb)
        RETURNING id
      `,
      [
        input.deliveryId,
        input.kind ?? "review",
        input.installationId,
        input.repoId,
        input.repo,
        input.prNumber,
        input.prUrl,
        input.headSha,
        input.action,
        input.actorLogin ?? null,
        JSON.stringify(input.payload ?? {}),
      ],
    );
    await client.query("COMMIT");
    return { duplicate: false, jobId: job.rows[0].id };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function recordDelivery(input: {
  deliveryId: string;
  event: string;
  action: string;
  installationId: number | null;
}): Promise<boolean> {
  await ensureDb();
  const result = await db().query<{ delivery_id: string }>(
    `
      INSERT INTO github_webhook_deliveries (
        delivery_id, event, action, installation_id, status
      )
      VALUES ($1, $2, $3, $4, 'queued')
      ON CONFLICT (delivery_id) DO NOTHING
      RETURNING delivery_id
    `,
    [input.deliveryId, input.event, input.action, input.installationId],
  );
  return Boolean(result.rows[0]);
}

export async function enqueueJob(input: {
  kind: ReviewJobKind;
  installationId: number;
  repoId: number;
  repo: string;
  prNumber: number;
  prUrl: string;
  headSha: string;
  action?: string;
  actorLogin?: string | null;
  payload?: Record<string, unknown>;
}): Promise<string> {
  await ensureDb();
  const result = await db().query<{ id: string }>(
    `
      INSERT INTO review_jobs (
        kind, installation_id, repo_id, repo, pr_number, pr_url, head_sha,
        action, actor_login, payload
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb)
      RETURNING id
    `,
    [
      input.kind,
      input.installationId,
      input.repoId,
      input.repo,
      input.prNumber,
      input.prUrl,
      input.headSha,
      input.action ?? "",
      input.actorLogin ?? null,
      JSON.stringify(input.payload ?? {}),
    ],
  );
  return result.rows[0].id;
}

export async function claimNextJob(
  leaseSeconds = 300,
  kind?: ReviewJob["kind"],
): Promise<ReviewJob | null> {
  await ensureDb();
  const client = await db().connect();
  try {
    await client.query("BEGIN");
    const selected = await client.query<JobRow>(
      `
        SELECT *
        FROM review_jobs
        WHERE ((
            status = 'pending' AND available_at <= now()
          ) OR (
            status = 'leased' AND lease_until < now()
          ))
          AND ($1::text IS NULL OR kind = $1)
        ORDER BY created_at ASC
        FOR UPDATE SKIP LOCKED
        LIMIT 1
      `,
      [kind ?? null],
    );
    if (!selected.rows[0]) {
      await client.query("COMMIT");
      return null;
    }
    const updated = await client.query<JobRow>(
      `
        UPDATE review_jobs
        SET status = 'leased',
            attempts = attempts + 1,
            lease_until = now() + ($2 * interval '1 second'),
            updated_at = now()
        WHERE id = $1
        RETURNING *
      `,
      [selected.rows[0].id, leaseSeconds],
    );
    await client.query("COMMIT");
    return mapJob(updated.rows[0]);
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function extendJobLease(
  id: string,
  leaseSeconds = 300,
): Promise<void> {
  await ensureDb();
  await db().query(
    `
      UPDATE review_jobs
      SET lease_until = now() + ($2 * interval '1 second'), updated_at = now()
      WHERE id = $1 AND status = 'leased'
    `,
    [id, leaseSeconds],
  );
}

export async function completeJob(id: string): Promise<void> {
  await ensureDb();
  await db().query(
    `
      UPDATE review_jobs
      SET status = 'completed', lease_until = NULL, last_error = NULL, updated_at = now()
      WHERE id = $1
    `,
    [id],
  );
}

export async function retryJob(
  id: string,
  error: string,
  delaySeconds: number,
): Promise<void> {
  await ensureDb();
  await db().query(
    `
      UPDATE review_jobs
      SET status = 'pending',
          available_at = now() + ($3 * interval '1 second'),
          lease_until = NULL,
          last_error = $2,
          updated_at = now()
      WHERE id = $1
    `,
    [id, error.slice(0, 2000), Math.max(1, delaySeconds)],
  );
}

export async function failJob(id: string, error: string): Promise<void> {
  await ensureDb();
  await db().query(
    `
      UPDATE review_jobs
      SET status = 'failed', lease_until = NULL, last_error = $2, updated_at = now()
      WHERE id = $1
    `,
    [id, error.slice(0, 2000)],
  );
}

export async function markDelivery(
  deliveryId: string,
  status: string,
  error?: string | null,
): Promise<void> {
  await ensureDb();
  await db().query(
    `
      UPDATE github_webhook_deliveries
      SET status = $2,
          error = $3,
          processed_at = CASE WHEN $2 IN ('completed', 'failed') THEN now() ELSE processed_at END
      WHERE delivery_id = $1
    `,
    [deliveryId, status, error?.slice(0, 2000) ?? null],
  );
}

export async function getWebhookDelivery(
  deliveryId: string,
): Promise<WebhookDelivery | null> {
  await ensureDb();
  const result = await db().query<{
    delivery_id: string;
    event: string;
    action: string;
    installation_id: string | null;
    status: string;
    error: string | null;
    received_at: Date;
    processed_at: Date | null;
  }>(
    "SELECT * FROM github_webhook_deliveries WHERE delivery_id = $1 LIMIT 1",
    [deliveryId],
  );
  const row = result.rows[0];
  return row
    ? {
        deliveryId: row.delivery_id,
        event: row.event,
        action: row.action,
        installationId: number(row.installation_id),
        status: row.status,
        error: row.error,
        receivedAt: row.received_at.toISOString(),
        processedAt: iso(row.processed_at),
      }
    : null;
}

export async function upsertReview(input: {
  installationId: number;
  repoId: number;
  repo: string;
  prNumber: number;
  prUrl: string;
  headSha: string;
  issueUrls: string[];
  issueDigest: string;
  contributor?: string;
}): Promise<GitHubReview> {
  await ensureDb();
  const result = await db().query<ReviewRow>(
    `
      INSERT INTO github_review_requests (
        installation_id, repo_id, repo, pr_number, pr_url, head_sha,
        issue_urls, issue_digest, contributor
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9)
      ON CONFLICT (repo_id, pr_number, head_sha, issue_digest)
      DO UPDATE SET
        contributor = CASE
          WHEN EXCLUDED.contributor <> '' THEN EXCLUDED.contributor
          ELSE github_review_requests.contributor
        END,
        updated_at = now()
      RETURNING *
    `,
    [
      input.installationId,
      input.repoId,
      input.repo,
      input.prNumber,
      input.prUrl,
      input.headSha,
      JSON.stringify(input.issueUrls),
      input.issueDigest,
      input.contributor?.slice(0, 80) ?? "",
    ],
  );
  return mapReview(result.rows[0]);
}

export async function getReviewById(id: string): Promise<GitHubReview | null> {
  await ensureDb();
  const result = await db().query<ReviewRow>(
    "SELECT * FROM github_review_requests WHERE id = $1 LIMIT 1",
    [id],
  );
  return result.rows[0] ? mapReview(result.rows[0]) : null;
}

export async function getLatestReviewForPullHead(
  repoId: number,
  prNumber: number,
  headSha: string,
): Promise<GitHubReview | null> {
  await ensureDb();
  const result = await db().query<ReviewRow>(
    `
      SELECT *
      FROM github_review_requests
      WHERE repo_id = $1 AND pr_number = $2 AND head_sha = $3
      ORDER BY created_at DESC
      LIMIT 1
    `,
    [repoId, prNumber, headSha],
  );
  return result.rows[0] ? mapReview(result.rows[0]) : null;
}

export async function listReviews(options: {
  limit?: number;
  offset?: number;
  search?: string;
} = {}): Promise<{ reviews: GitHubReview[]; hasMore: boolean }> {
  await ensureDb();
  const limit = Math.min(Math.max(options.limit ?? 20, 1), 50);
  const offset = Math.max(options.offset ?? 0, 0);
  const values: unknown[] = [];
  let filter = "";
  if (options.search?.trim()) {
    values.push(`%${options.search.trim()}%`);
    filter = `WHERE repo ILIKE $${values.length} OR pr_url ILIKE $${values.length} OR contributor ILIKE $${values.length}`;
  }
  values.push(limit + 1, offset);
  const result = await db().query<ReviewRow>(
    `
      SELECT *
      FROM github_review_requests
      ${filter}
      ORDER BY created_at DESC
      LIMIT $${values.length - 1}
      OFFSET $${values.length}
    `,
    values,
  );
  return {
    reviews: result.rows.slice(0, limit).map(mapReview),
    hasMore: result.rows.length > limit,
  };
}

export async function listReviewsForPull(
  repoId: number,
  prNumber: number,
): Promise<GitHubReview[]> {
  await ensureDb();
  const result = await db().query<ReviewRow>(
    `
      SELECT *
      FROM github_review_requests
      WHERE repo_id = $1 AND pr_number = $2
      ORDER BY created_at DESC
      LIMIT 50
    `,
    [repoId, prNumber],
  );
  return result.rows.map(mapReview);
}

export async function setReviewRunning(
  id: string,
  checkRunId: number | null,
): Promise<void> {
  await ensureDb();
  await db().query(
    `
      UPDATE github_review_requests
      SET status = 'running', check_run_id = COALESCE($2, check_run_id),
          error = NULL, updated_at = now()
      WHERE id = $1
    `,
    [id, checkRunId],
  );
}

export async function setReviewChainProgress(input: {
  id: string;
  chainReviewId?: number | null;
  filingTx?: string | null;
  adjudicationTx?: string | null;
  status?: Extract<ReviewStatus, "queued" | "running">;
}): Promise<GitHubReview> {
  await ensureDb();
  const result = await db().query<ReviewRow>(
    `
      UPDATE github_review_requests SET
        chain_review_id = COALESCE($2, chain_review_id),
        filing_tx = COALESCE($3, filing_tx),
        adjudication_tx = COALESCE($4, adjudication_tx),
        status = COALESCE($5, status),
        error = NULL,
        updated_at = now()
      WHERE id = $1
      RETURNING *
    `,
    [
      input.id,
      input.chainReviewId ?? null,
      input.filingTx ?? null,
      input.adjudicationTx ?? null,
      input.status ?? null,
    ],
  );
  return mapReview(result.rows[0]);
}

export async function resetReviewForRetry(id: string): Promise<GitHubReview> {
  await ensureDb();
  const result = await db().query<ReviewRow>(
    `
      UPDATE github_review_requests
      SET status = 'queued', error = NULL, updated_at = now()
      WHERE id = $1
      RETURNING *
    `,
    [id],
  );
  return mapReview(result.rows[0]);
}

export async function clearReviewAdjudicationTx(id: string): Promise<void> {
  await ensureDb();
  await db().query(
    `
      UPDATE github_review_requests
      SET adjudication_tx = NULL, updated_at = now()
      WHERE id = $1
    `,
    [id],
  );
}

export async function supersedeReviews(input: {
  repoId: number;
  prNumber: number;
  headSha: string;
  issueDigest: string;
  keepId: string;
}): Promise<GitHubReview[]> {
  await ensureDb();
  const result = await db().query<ReviewRow>(
    `
      UPDATE github_review_requests
      SET status = 'superseded', error = NULL, updated_at = now()
      WHERE repo_id = $1
        AND pr_number = $2
        AND id <> $3
        AND status IN ('queued', 'running')
        AND (head_sha <> $4 OR issue_digest <> $5)
      RETURNING *
    `,
    [input.repoId, input.prNumber, input.keepId, input.headSha, input.issueDigest],
  );
  return result.rows.map(mapReview);
}

export async function saveReviewResult(input: {
  id: string;
  status: "passed" | "failed";
  passed: boolean;
  confidence: number;
  contributor: string;
  summary: string;
  findings: string[];
  issues: ReviewIssueResult[];
  evidence: Record<string, unknown>;
  evidenceDigest: string;
  chainReviewId: number;
  filingTx: string | null;
  adjudicationTx: string | null;
}): Promise<GitHubReview> {
  await ensureDb();
  const result = await db().query<ReviewRow>(
    `
      UPDATE github_review_requests SET
        status = $2,
        passed = $3,
        confidence = $4,
        contributor = $5,
        summary = $6,
        findings = $7::jsonb,
        issues = $8::jsonb,
        evidence = $9::jsonb,
        evidence_digest = $10,
        chain_review_id = $11,
        filing_tx = $12,
        adjudication_tx = $13,
        error = NULL,
        updated_at = now()
      WHERE id = $1
      RETURNING *
    `,
    [
      input.id,
      input.status,
      input.passed,
      input.confidence,
      input.contributor,
      input.summary,
      JSON.stringify(input.findings),
      JSON.stringify(input.issues),
      JSON.stringify(input.evidence),
      input.evidenceDigest,
      input.chainReviewId,
      input.filingTx,
      input.adjudicationTx,
    ],
  );
  return mapReview(result.rows[0]);
}

export async function markReviewSkipped(input: {
  id: string;
  summary: string;
  evidence?: Record<string, unknown>;
}): Promise<GitHubReview> {
  await ensureDb();
  const result = await db().query<ReviewRow>(
    `
      UPDATE github_review_requests
      SET status = 'skipped', passed = NULL, summary = $2,
          evidence = $3::jsonb, error = NULL, updated_at = now()
      WHERE id = $1
      RETURNING *
    `,
    [input.id, input.summary, JSON.stringify(input.evidence ?? {})],
  );
  return mapReview(result.rows[0]);
}

export async function setReviewStatus(
  id: string,
  status: ReviewStatus,
  error?: string | null,
): Promise<GitHubReview> {
  await ensureDb();
  const result = await db().query<ReviewRow>(
    `
      UPDATE github_review_requests
      SET status = $2, error = $3, updated_at = now()
      WHERE id = $1
      RETURNING *
    `,
    [id, status, error?.slice(0, 2000) ?? null],
  );
  return mapReview(result.rows[0]);
}

export async function setReviewCheckRun(
  id: string,
  checkRunId: number,
): Promise<void> {
  await ensureDb();
  await db().query(
    "UPDATE github_review_requests SET check_run_id = $2, updated_at = now() WHERE id = $1",
    [id, checkRunId],
  );
}

export async function setReviewComment(
  id: string,
  commentId: number,
): Promise<void> {
  await ensureDb();
  await db().query(
    "UPDATE github_review_requests SET sticky_comment_id = $2, updated_at = now() WHERE id = $1",
    [id, commentId],
  );
}

export async function upsertPullState(input: {
  installationId: number;
  repoId: number;
  repo: string;
  prNumber: number;
  prUrl: string;
  headSha: string;
}): Promise<ReturnType<typeof mapPullState>> {
  await ensureDb();
  const result = await db().query<PullStateRow>(
    `
      INSERT INTO github_pull_states (
        installation_id, repo_id, repo, pr_number, pr_url, current_head_sha
      )
      VALUES ($1, $2, $3, $4, $5, $6)
      ON CONFLICT (repo_id, pr_number)
      DO UPDATE SET
        installation_id = EXCLUDED.installation_id,
        repo = EXCLUDED.repo,
        pr_url = EXCLUDED.pr_url,
        current_head_sha = EXCLUDED.current_head_sha,
        updated_at = now()
      RETURNING *
    `,
    [
      input.installationId,
      input.repoId,
      input.repo,
      input.prNumber,
      input.prUrl,
      input.headSha,
    ],
  );
  return mapPullState(result.rows[0]);
}

export async function getPullState(
  repoId: number,
  prNumber: number,
): Promise<ReturnType<typeof mapPullState> | null> {
  await ensureDb();
  const result = await db().query<PullStateRow>(
    "SELECT * FROM github_pull_states WHERE repo_id = $1 AND pr_number = $2 LIMIT 1",
    [repoId, prNumber],
  );
  return result.rows[0] ? mapPullState(result.rows[0]) : null;
}

export async function setPullCheckRun(
  repoId: number,
  prNumber: number,
  checkRunId: number,
): Promise<void> {
  await ensureDb();
  await db().query(
    `
      UPDATE github_pull_states
      SET check_run_id = $3, updated_at = now()
      WHERE repo_id = $1 AND pr_number = $2
    `,
    [repoId, prNumber, checkRunId],
  );
}

export async function setPullReview(
  repoId: number,
  prNumber: number,
  reviewId: string,
): Promise<void> {
  await ensureDb();
  await db().query(
    `
      UPDATE github_pull_states
      SET current_review_id = $3, updated_at = now()
      WHERE repo_id = $1 AND pr_number = $2
    `,
    [repoId, prNumber, reviewId],
  );
}

export async function setPullComment(
  repoId: number,
  prNumber: number,
  commentId: number,
): Promise<void> {
  await ensureDb();
  await db().query(
    `
      UPDATE github_pull_states
      SET sticky_comment_id = $3, updated_at = now()
      WHERE repo_id = $1 AND pr_number = $2
    `,
    [repoId, prNumber, commentId],
  );
}

export async function recordOverride(input: {
  reviewId: string | null;
  repoId: number;
  prNumber: number;
  headSha: string;
  actorLogin: string;
  actorId: number | null;
  action: "applied" | "removed";
  reason: string;
  override: boolean;
}): Promise<void> {
  await ensureDb();
  const client = await db().connect();
  try {
    await client.query("BEGIN");
    await client.query(
      `
        INSERT INTO github_review_overrides (
          review_id, repo_id, pr_number, head_sha, actor_login, actor_id,
          action, reason
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
      `,
      [
        input.reviewId,
        input.repoId,
        input.prNumber,
        input.headSha,
        input.actorLogin,
        input.actorId,
        input.action,
        input.reason.slice(0, 1000),
      ],
    );
    await client.query(
      `
        UPDATE github_pull_states
        SET override_actor = CASE WHEN $3 THEN $4 ELSE NULL END,
            override_at = CASE WHEN $3 THEN now() ELSE NULL END,
            override_reason = CASE WHEN $3 THEN $5 ELSE NULL END,
            updated_at = now()
        WHERE repo_id = $1 AND pr_number = $2
      `,
      [input.repoId, input.prNumber, input.override, input.actorLogin, input.reason],
    );
    if (input.reviewId) {
      await client.query(
        `
          UPDATE github_review_requests
          SET override_actor = CASE WHEN $3 THEN $4 ELSE NULL END,
              override_at = CASE WHEN $3 THEN now() ELSE NULL END,
              status = CASE
                WHEN $3 THEN 'overridden'
                WHEN status = 'overridden' AND passed IS NULL THEN 'queued'
                WHEN passed IS TRUE THEN 'passed'
                WHEN passed IS FALSE THEN 'failed'
                ELSE status
              END,
              updated_at = now()
          WHERE id = $1
        `,
        [input.reviewId, input.repoId, input.override, input.actorLogin],
      );
    }
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
