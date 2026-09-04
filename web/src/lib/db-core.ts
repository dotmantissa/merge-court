import pg from "pg";

import type {
  CaseLeaderboardEntry,
  ContributorStats,
  ContributorSummary,
  CourtCase,
  GitHubPreview,
  GitHubProfile,
  AppealStatus,
} from "@/lib/types";
import { scoreCaseQuality, scoreContributor } from "@/lib/scoring";

const globalDb = globalThis as unknown as {
  mergeCourtPool?: pg.Pool;
  mergeCourtSchema?: Promise<void>;
};

export function db(): pg.Pool {
  if (!globalDb.mergeCourtPool) {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) {
      throw new Error("DATABASE_URL is not configured");
    }
    globalDb.mergeCourtPool = new pg.Pool({
      connectionString,
      max: 8,
      idleTimeoutMillis: 20_000,
      connectionTimeoutMillis: 15_000,
    });
  }
  return globalDb.mergeCourtPool;
}

async function createSchema() {
  const pool = db();
  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      privy_id TEXT UNIQUE NOT NULL,
      email TEXT NOT NULL,
      github_login TEXT UNIQUE,
      github_profile JSONB NOT NULL DEFAULT '{}'::jsonb,
      github_synced_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );

    CREATE TABLE IF NOT EXISTS cases (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      request_ref TEXT UNIQUE NOT NULL,
      issue_url TEXT NOT NULL,
      pr_url TEXT UNIQUE NOT NULL,
      repo TEXT NOT NULL,
      bounty_tier TEXT NOT NULL,
      bounty_amount NUMERIC(78, 0) NOT NULL,
      chain_case_id BIGINT UNIQUE,
      filing_tx TEXT,
      adjudication_tx TEXT,
      review_attempts INT NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'queued',
      verdict TEXT,
      payout_bps INT NOT NULL DEFAULT 0,
      confidence INT NOT NULL DEFAULT 0,
      contributor TEXT NOT NULL DEFAULT '',
      summary TEXT NOT NULL DEFAULT '',
      reason_code TEXT NOT NULL DEFAULT '',
      duplicate_of TEXT NOT NULL DEFAULT '',
      issue_fit INT NOT NULL DEFAULT 0,
      code_quality INT NOT NULL DEFAULT 0,
      tests_score INT NOT NULL DEFAULT 0,
      originality INT NOT NULL DEFAULT 0,
      engagement INT NOT NULL DEFAULT 0,
      findings JSONB NOT NULL DEFAULT '[]'::jsonb,
      evidence JSONB NOT NULL DEFAULT '{}'::jsonb,
      preview JSONB,
      error TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );

    CREATE TABLE IF NOT EXISTS appeals (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      case_id UUID NOT NULL REFERENCES cases(id) ON DELETE CASCADE,
      user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      reason TEXT NOT NULL,
      bond NUMERIC(78, 0) NOT NULL,
      appeal_tx TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'submitted',
      error TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );

    CREATE INDEX IF NOT EXISTS cases_user_created_idx
      ON cases(user_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS cases_status_created_idx
      ON cases(status, created_at DESC);
    CREATE INDEX IF NOT EXISTS appeals_case_created_idx
      ON appeals(case_id, created_at DESC);

    ALTER TABLE users ADD COLUMN IF NOT EXISTS github_login TEXT;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS github_profile JSONB
      NOT NULL DEFAULT '{}'::jsonb;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS github_synced_at TIMESTAMPTZ;
    CREATE UNIQUE INDEX IF NOT EXISTS users_github_login_idx
      ON users(github_login) WHERE github_login IS NOT NULL;
    CREATE UNIQUE INDEX IF NOT EXISTS cases_issue_url_idx
      ON cases(issue_url);
    ALTER TABLE cases ADD COLUMN IF NOT EXISTS review_attempts INT
      NOT NULL DEFAULT 0;
    ALTER TABLE appeals ADD COLUMN IF NOT EXISTS error TEXT;
  `);
}

export function ensureDb(): Promise<void> {
  if (!globalDb.mergeCourtSchema) {
    globalDb.mergeCourtSchema = createSchema().catch((error) => {
      globalDb.mergeCourtSchema = undefined;
      throw error;
    });
  }
  return globalDb.mergeCourtSchema;
}

type CaseRow = {
  id: string;
  user_id: string;
  request_ref: string;
  issue_url: string;
  pr_url: string;
  repo: string;
  bounty_tier: CourtCase["bountyTier"];
  bounty_amount: string;
  chain_case_id: string | null;
  filing_tx: string | null;
  adjudication_tx: string | null;
  latest_appeal_status?: AppealStatus | null;
  latest_appeal_error?: string | null;
  review_attempts: number;
  status: string;
  verdict: CourtCase["verdict"];
  payout_bps: number;
  confidence: number;
  contributor: string;
  summary: string;
  reason_code: string;
  duplicate_of: string;
  issue_fit: number;
  code_quality: number;
  tests_score: number;
  originality: number;
  engagement: number;
  findings: string[];
  evidence: Record<string, unknown>;
  preview: GitHubPreview | null;
  error: string | null;
  created_at: Date;
  updated_at: Date;
};

export function mapCase(row: CaseRow): CourtCase {
  return {
    id: row.id,
    userId: row.user_id,
    requestRef: row.request_ref,
    issueUrl: row.issue_url,
    prUrl: row.pr_url,
    repo: row.repo,
    bountyTier: row.bounty_tier,
    bountyAmount: row.bounty_amount,
    chainCaseId: row.chain_case_id ? Number(row.chain_case_id) : null,
    filingTx: row.filing_tx,
    adjudicationTx: row.adjudication_tx,
    appealStatus: row.latest_appeal_status ?? null,
    appealError: row.latest_appeal_error ?? null,
    reviewAttempts: row.review_attempts ?? 0,
    status: row.status,
    verdict: row.verdict,
    payoutBps: row.payout_bps,
    confidence: row.confidence,
    contributor: row.contributor,
    summary: row.summary,
    reasonCode: row.reason_code,
    duplicateOf: row.duplicate_of,
    scores: {
      issueFit: row.issue_fit,
      codeQuality: row.code_quality,
      tests: row.tests_score,
      originality: row.originality,
      engagement: row.engagement,
    },
    findings: Array.isArray(row.findings) ? row.findings : [],
    evidence: row.evidence ?? {},
    preview: row.preview,
    error: row.error,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };
}

export async function getCaseById(id: string): Promise<CourtCase | null> {
  await ensureDb();
  const result = await db().query<CaseRow>(
    `
      SELECT
        c.*,
        latest_appeal.status AS latest_appeal_status,
        latest_appeal.error AS latest_appeal_error
      FROM cases c
      LEFT JOIN LATERAL (
        SELECT status, error
        FROM appeals
        WHERE case_id = c.id
        ORDER BY created_at DESC
        LIMIT 1
      ) latest_appeal ON true
      WHERE c.id = $1
      LIMIT 1
    `,
    [id],
  );
  return result.rows[0] ? mapCase(result.rows[0]) : null;
}

export type LatestAppeal = {
  id: string;
  appealTx: string;
  status: AppealStatus;
  error: string | null;
};

export async function getLatestAppeal(
  caseId: string,
): Promise<LatestAppeal | null> {
  await ensureDb();
  const result = await db().query<{
    id: string;
    appeal_tx: string;
    status: LatestAppeal["status"];
    error: string | null;
  }>(
    `
      SELECT id, appeal_tx, status, error
      FROM appeals
      WHERE case_id = $1
      ORDER BY created_at DESC
      LIMIT 1
    `,
    [caseId],
  );
  const row = result.rows[0];
  return row
    ? { id: row.id, appealTx: row.appeal_tx, status: row.status, error: row.error }
    : null;
}

type ContributorRow = {
  id: string;
  github_login: string;
  github_profile: GitHubProfile;
  created_at: Date;
  total_cases: string;
  active_cases: string;
  ruled_cases: string;
  full_payouts: string;
  average_case_score: string | null;
};

function contributorFromRow(row: ContributorRow): ContributorSummary {
  const stats: ContributorStats = {
    totalCases: Number(row.total_cases),
    activeCases: Number(row.active_cases),
    ruledCases: Number(row.ruled_cases),
    fullPayouts: Number(row.full_payouts),
    averageCaseScore:
      row.average_case_score === null ? null : Number(row.average_case_score),
  };
  return {
    login: row.github_login,
    name: row.github_profile.name || row.github_login,
    avatarUrl: row.github_profile.avatarUrl,
    profileUrl: row.github_profile.profileUrl,
    score: scoreContributor(row.github_profile),
    github: row.github_profile,
    stats,
    joinedAt: row.created_at.toISOString(),
  };
}

export async function listContributors(options: {
  search?: string;
  limit?: number;
  offset?: number;
}): Promise<{ contributors: ContributorSummary[]; hasMore: boolean }> {
  await ensureDb();
  const limit = Math.min(Math.max(options.limit ?? 10, 1), 10);
  const offset = Math.max(options.offset ?? 0, 0);
  const search = options.search?.trim() ?? "";
  const values: unknown[] = [];
  const filters = ["u.github_login IS NOT NULL"];
  if (search) {
    values.push(`%${search}%`);
    filters.push(
      `(u.github_login ILIKE $${values.length} OR COALESCE(u.github_profile->>'name', '') ILIKE $${values.length})`,
    );
  }
  const result = await db().query<ContributorRow>(
    `
      SELECT
        u.id,
        u.github_login,
        u.github_profile,
        u.created_at,
        count(c.id)::text AS total_cases,
        count(c.id) FILTER (
          WHERE c.status IN ('submitting', 'filing', 'filed', 'dispatching', 'retrying', 'reviewing', 'appealed')
        )::text AS active_cases,
        count(c.id) FILTER (WHERE c.status = 'ruled')::text AS ruled_cases,
        count(c.id) FILTER (WHERE c.verdict = 'FULL')::text AS full_payouts,
        avg(
          CASE
            WHEN c.issue_fit > 0 OR c.code_quality > 0 OR c.tests_score > 0
            THEN c.issue_fit * 0.5 + c.code_quality * 0.2 + c.tests_score * 0.15
              + c.originality * 0.1 + c.engagement * 0.05
            ELSE NULL
          END
        )::text AS average_case_score
      FROM users u
      LEFT JOIN cases c ON c.user_id = u.id
      WHERE ${filters.join(" AND ")}
      GROUP BY u.id
    `,
    values,
  );
  const ranked = result.rows.map(contributorFromRow);
  ranked.sort(
    (left, right) =>
      right.score - left.score ||
      right.stats.totalCases - left.stats.totalCases ||
      left.joinedAt.localeCompare(right.joinedAt),
  );
  const rows = ranked.slice(offset, offset + limit + 1);
  return {
    contributors: rows.slice(0, limit),
    hasMore: rows.length > limit,
  };
}

type CaseLeaderboardRow = CaseRow & {
  github_login: string;
  github_name: string;
  github_avatar_url: string;
};

export async function listCaseLeaderboard(options: {
  search?: string;
  limit?: number;
  offset?: number;
}): Promise<{ cases: CaseLeaderboardEntry[]; hasMore: boolean }> {
  await ensureDb();
  const limit = Math.min(Math.max(options.limit ?? 10, 1), 10);
  const offset = Math.max(options.offset ?? 0, 0);
  const search = options.search?.trim() ?? "";
  const values: unknown[] = [];
  const filters = [
    "(c.issue_fit > 0 OR c.code_quality > 0 OR c.tests_score > 0 OR c.originality > 0 OR c.engagement > 0)",
  ];
  if (search) {
    values.push(`%${search}%`);
    filters.push(
      `(c.repo ILIKE $${values.length} OR c.pr_url ILIKE $${values.length} OR COALESCE(u.github_login, '') ILIKE $${values.length})`,
    );
  }
  values.push(limit + 1, offset);
  const result = await db().query<CaseLeaderboardRow>(
    `
      SELECT
        c.*,
        u.github_login,
        COALESCE(u.github_profile->>'name', u.github_login) AS github_name,
        COALESCE(u.github_profile->>'avatarUrl', '') AS github_avatar_url
      FROM cases c
      JOIN users u ON u.id = c.user_id
      WHERE ${filters.join(" AND ")}
      ORDER BY
        c.issue_fit * 0.5 + c.code_quality * 0.2 + c.tests_score * 0.15
          + c.originality * 0.1 + c.engagement * 0.05 DESC,
        c.created_at DESC
      LIMIT $${values.length - 1}
      OFFSET $${values.length}
    `,
    values,
  );
  const cases = result.rows
    .map((row) => {
      const courtCase = mapCase(row);
      const caseScore = scoreCaseQuality(courtCase.scores, courtCase.preview);
      if (caseScore === null) return null;
      return {
        ...courtCase,
        caseScore,
        contributorProfile: {
          login: row.github_login,
          name: row.github_name,
          avatarUrl: row.github_avatar_url,
        },
      };
    })
    .filter((item): item is CaseLeaderboardEntry => item !== null);
  return {
    cases: cases.slice(0, limit),
    hasMore: result.rows.length > limit,
  };
}

export async function getContributor(
  login: string,
): Promise<{ contributor: ContributorSummary; cases: CourtCase[] } | null> {
  await ensureDb();
  const result = await db().query<ContributorRow>(
    `
      SELECT
        u.id,
        u.github_login,
        u.github_profile,
        u.created_at,
        count(c.id)::text AS total_cases,
        count(c.id) FILTER (
          WHERE c.status IN ('submitting', 'filing', 'filed', 'dispatching', 'retrying', 'reviewing', 'appealed')
        )::text AS active_cases,
        count(c.id) FILTER (WHERE c.status = 'ruled')::text AS ruled_cases,
        count(c.id) FILTER (WHERE c.verdict = 'FULL')::text AS full_payouts,
        avg(
          CASE
            WHEN c.issue_fit > 0 OR c.code_quality > 0 OR c.tests_score > 0
            THEN c.issue_fit * 0.5 + c.code_quality * 0.2 + c.tests_score * 0.15
              + c.originality * 0.1 + c.engagement * 0.05
            ELSE NULL
          END
        )::text AS average_case_score
      FROM users u
      LEFT JOIN cases c ON c.user_id = u.id
      WHERE lower(u.github_login) = lower($1)
      GROUP BY u.id
      LIMIT 1
    `,
    [login],
  );
  const row = result.rows[0];
  if (!row) return null;
  const caseResult = await db().query<CaseRow>(
    "SELECT * FROM cases WHERE user_id = $1 ORDER BY created_at DESC LIMIT 60",
    [row.id],
  );
  return {
    contributor: contributorFromRow(row),
    cases: caseResult.rows.map(mapCase),
  };
}
