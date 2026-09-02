import pg from "pg";

import type { CourtCase, GitHubPreview } from "@/lib/types";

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
    ALTER TABLE cases ADD COLUMN IF NOT EXISTS review_attempts INT
      NOT NULL DEFAULT 0;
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
    "SELECT * FROM cases WHERE id = $1 LIMIT 1",
    [id],
  );
  return result.rows[0] ? mapCase(result.rows[0]) : null;
}
