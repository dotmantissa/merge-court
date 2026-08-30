import "server-only";

import { createHash } from "node:crypto";

import { db, ensureDb, getCaseById, mapCase } from "@/lib/db";
import {
  appealTransaction,
  readCourt,
  transactionState,
  waitAccepted,
  writeCourt,
} from "@/lib/chain";
import type { AuthUser } from "@/lib/auth";
import type { BountyTier, CourtCase, GitHubPreview } from "@/lib/types";

type ChainCase = {
  exists?: boolean;
  case_id?: number | string;
  status?: string;
  verdict?: CourtCase["verdict"];
  payout_bps?: number | string;
  confidence?: number | string;
  contributor?: string;
  summary?: string;
  reason_code?: string;
  duplicate_of?: string;
  issue_fit?: number | string;
  code_quality?: number | string;
  tests?: number | string;
  originality?: number | string;
  engagement?: number | string;
  findings?: string[];
  evidence?: Record<string, unknown>;
};

function transactionHash(value: unknown): string {
  if (typeof value === "string") return value;
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    for (const key of ["transactionHash", "txHash", "hash", "transaction_hash"]) {
      if (typeof record[key] === "string") return record[key] as string;
    }
  }
  return JSON.stringify(value);
}

function friendlyError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  if (message.includes("[EXPECTED]")) {
    return message.split("[EXPECTED]").pop()?.trim() || "The case was rejected";
  }
  if (message.toLowerCase().includes("rate")) {
    return "The court is busy. Your case is saved and can be retried.";
  }
  return message.slice(0, 500);
}

export async function createCourtCase(input: {
  user: AuthUser;
  issueUrl: string;
  prUrl: string;
  repo: string;
  bountyTier: BountyTier;
  bountyAmount: bigint;
  preview: GitHubPreview;
}): Promise<CourtCase> {
  await ensureDb();
  const recent = await db().query<{ count: string }>(
    `
      SELECT count(*)::text AS count
      FROM cases
      WHERE user_id = $1 AND created_at > now() - interval '24 hours'
    `,
    [input.user.id],
  );
  if (Number(recent.rows[0].count) >= 5) {
    throw new Error("You have reached today’s case limit");
  }

  const requestRef = createHash("sha256")
    .update(`${input.user.privyId}:${input.prUrl}`)
    .digest("hex");
  const inserted = await db().query(
    `
      INSERT INTO cases (
        user_id, request_ref, issue_url, pr_url, repo,
        bounty_tier, bounty_amount, status, preview
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, 'submitting', $8)
      ON CONFLICT (pr_url) DO NOTHING
      RETURNING *
    `,
    [
      input.user.id,
      requestRef,
      input.issueUrl,
      input.prUrl,
      input.repo,
      input.bountyTier,
      input.bountyAmount.toString(),
      JSON.stringify(input.preview),
    ],
  );
  if (!inserted.rows[0]) {
    throw new Error("That pull request already has a case");
  }
  const localId = inserted.rows[0].id as string;

  try {
    const filingTx = await writeCourt("file_case", [
      requestRef,
      input.issueUrl,
      input.prUrl,
      input.bountyTier,
      input.bountyAmount,
    ]);
    await db().query(
      `
        UPDATE cases
        SET filing_tx = $2, status = 'filing', updated_at = now()
        WHERE id = $1
      `,
      [localId, filingTx],
    );
    await waitAccepted(filingTx);
    const chainCaseId = Number(await readCourt<number>("get_pr_case", [input.prUrl]));
    if (!Number.isSafeInteger(chainCaseId) || chainCaseId <= 0) {
      throw new Error("The filed case could not be located on GenLayer");
    }
    await db().query(
      `
        UPDATE cases
        SET chain_case_id = $2, status = 'filed', updated_at = now()
        WHERE id = $1
      `,
      [localId, chainCaseId],
    );

    const adjudicationTx = await writeCourt("adjudicate", [chainCaseId]);
    await db().query(
      `
        UPDATE cases
        SET adjudication_tx = $2, status = 'reviewing', updated_at = now()
        WHERE id = $1
      `,
      [localId, adjudicationTx],
    );
  } catch (error) {
    await db().query(
      `
        UPDATE cases
        SET status = 'failed', error = $2, updated_at = now()
        WHERE id = $1
      `,
      [localId, friendlyError(error)],
    );
    throw error;
  }
  const saved = await getCaseById(localId);
  if (!saved) throw new Error("Case persistence failed");
  return saved;
}

export async function syncCourtCase(id: string): Promise<CourtCase | null> {
  const local = await getCaseById(id);
  if (!local) return null;
  if (!local.chainCaseId) return local;

  if (
    local.adjudicationTx &&
    (local.status === "reviewing" || local.status === "appealed")
  ) {
    try {
      const tx = await transactionState(local.adjudicationTx as `0x${string}`);
      const statusName = String(
        (tx as { statusName?: string }).statusName ?? "",
      ).toUpperCase();
      if (statusName === "ACCEPTED" || statusName === "FINALIZED") {
        const chain = await readCourt<ChainCase>("get_case", [local.chainCaseId]);
        if (chain.exists && chain.verdict) {
          await db().query(
            `
              UPDATE cases SET
                status = 'ruled',
                verdict = $2,
                payout_bps = $3,
                confidence = $4,
                contributor = $5,
                summary = $6,
                reason_code = $7,
                duplicate_of = $8,
                issue_fit = $9,
                code_quality = $10,
                tests_score = $11,
                originality = $12,
                engagement = $13,
                findings = $14,
                evidence = $15,
                error = NULL,
                updated_at = now()
              WHERE id = $1
            `,
            [
              id,
              chain.verdict,
              Number(chain.payout_bps ?? 0),
              Number(chain.confidence ?? 0),
              chain.contributor ?? "",
              chain.summary ?? "",
              chain.reason_code ?? "",
              chain.duplicate_of ?? "",
              Number(chain.issue_fit ?? 0),
              Number(chain.code_quality ?? 0),
              Number(chain.tests ?? 0),
              Number(chain.originality ?? 0),
              Number(chain.engagement ?? 0),
              JSON.stringify(chain.findings ?? []),
              JSON.stringify(chain.evidence ?? {}),
            ],
          );
        }
      }
    } catch {
      return local;
    }
  }
  return getCaseById(id);
}

export async function listCases(options: {
  userId?: string;
  limit?: number;
}): Promise<CourtCase[]> {
  await ensureDb();
  const values: unknown[] = [];
  const where = options.userId ? "WHERE user_id = $1" : "";
  if (options.userId) values.push(options.userId);
  const limit = Math.min(options.limit ?? 50, 100);
  values.push(limit);
  const result = await db().query(
    `
      SELECT * FROM cases
      ${where}
      ORDER BY created_at DESC
      LIMIT $${values.length}
    `,
    values,
  );
  return result.rows.map(mapCase);
}

export async function appealCourtCase(input: {
  user: AuthUser;
  caseId: string;
  reason: string;
}) {
  await ensureDb();
  const local = await syncCourtCase(input.caseId);
  if (!local || local.userId !== input.user.id) {
    throw new Error("Case not found");
  }
  if (!local.adjudicationTx || local.status !== "ruled") {
    throw new Error("This case is not ready for appeal");
  }
  const count = await db().query<{ count: string }>(
    "SELECT count(*)::text AS count FROM appeals WHERE case_id = $1",
    [input.caseId],
  );
  if (Number(count.rows[0].count) >= 2) {
    throw new Error("This case has reached its appeal limit");
  }
  const { bond, result } = await appealTransaction(
    local.adjudicationTx as `0x${string}`,
  );
  const appealTx = transactionHash(result);
  await db().query(
    `
      INSERT INTO appeals (case_id, user_id, reason, bond, appeal_tx)
      VALUES ($1, $2, $3, $4, $5)
    `,
    [input.caseId, input.user.id, input.reason, bond.toString(), appealTx],
  );
  await db().query(
    `
      UPDATE cases SET status = 'appealed', updated_at = now()
      WHERE id = $1
    `,
    [input.caseId],
  );
  return { bond: bond.toString(), appealTx };
}
