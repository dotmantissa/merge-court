import "server-only";

import { createHash } from "node:crypto";

import {
  db,
  ensureDb,
  getCaseById,
  getLatestAppeal,
  mapCase,
} from "@/lib/db";
import {
  appealTransaction,
  readCourt,
  transactionState,
  waitAccepted,
  writeCourt,
} from "@/lib/chain";
import { syncAppealLifecycle } from "@/lib/appeal-lifecycle";
import type { AuthUser } from "@/lib/auth";
import { contractAddress, legacyContractAddress } from "@/lib/env";
import {
  isDecidedReviewTransaction,
  reviewFailureMessage,
  type ReviewTransaction,
} from "@/lib/review-transaction";
import type { BountyTier, CourtCase, GitHubPreview } from "@/lib/types";

export type DuplicateCaseMatch = {
  id: string;
  issueUrl: string;
  prUrl: string;
  match: "issue" | "pull_request" | "both";
};

export class DuplicateCaseError extends Error {
  readonly case: DuplicateCaseMatch;

  constructor(caseMatch: DuplicateCaseMatch) {
    const message =
      caseMatch.match === "both"
        ? "That issue and pull request already have a Merge Court case."
        : caseMatch.match === "issue"
          ? "That issue already has a Merge Court case."
          : "That pull request already has a Merge Court case.";
    super(message);
    this.name = "DuplicateCaseError";
    this.case = caseMatch;
  }
}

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

function caseContractAddress(value: string | null): `0x${string}` {
  if (!value) return legacyContractAddress();
  if (!/^0x[0-9a-fA-F]{40}$/.test(value)) {
    throw new Error("The stored case contract address is invalid");
  }
  return value as `0x${string}`;
}

function friendlyError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  const code =
    error && typeof error === "object" && "code" in error
      ? String((error as { code?: unknown }).code ?? "")
      : "";
  const constraint =
    error && typeof error === "object" && "constraint" in error
      ? String((error as { constraint?: unknown }).constraint ?? "")
      : "";
  if (
    (code === "23505" && constraint === "cases_contract_chain_idx") ||
    message.includes("cases_contract_chain_idx")
  ) {
    return "The chain returned a case number already indexed by this docket. Refresh and try filing again.";
  }
  if (
    (code === "23505" && constraint === "cases_pr_url_key") ||
    message.includes("cases_pr_url_key")
  ) {
    return "That pull request already has a case.";
  }
  if (message.includes("[EXPECTED]")) {
    return message.split("[EXPECTED]").pop()?.trim() || "The case was rejected";
  }
  if (message.toLowerCase().includes("rate")) {
    return "The court is busy. Your case is saved and can be retried.";
  }
  return message.slice(0, 500);
}

async function saveRuling(id: string, chain: ChainCase) {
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

async function startReview(
  id: string,
  chainCaseId: number,
  address: `0x${string}`,
) {
  const claimed = await db().query(
    `
      UPDATE cases
      SET status = 'dispatching', error = NULL, updated_at = now()
      WHERE id = $1 AND status = 'filed'
      RETURNING id
    `,
    [id],
  );
  if (!claimed.rows[0]) return;
  try {
    const adjudicationTx = await writeCourt(
      "adjudicate",
      [chainCaseId],
      address,
    );
    await db().query(
      `
        UPDATE cases
        SET adjudication_tx = $2,
            review_attempts = review_attempts + 1,
            status = 'reviewing',
            error = NULL,
            updated_at = now()
        WHERE id = $1
      `,
      [id, adjudicationTx],
    );
  } catch (error) {
    const message = friendlyError(error);
    await db().query(
      `
        UPDATE cases
        SET status = 'failed', error = $2, updated_at = now()
        WHERE id = $1
      `,
      [id, message],
    );
    throw new Error(message);
  }
}

async function findDuplicateCase(
  issueUrl: string,
  prUrl: string,
): Promise<DuplicateCaseMatch | null> {
  const result = await db().query<{
    id: string;
    issue_url: string;
    pr_url: string;
  }>(
    `
      SELECT id, issue_url, pr_url
      FROM cases
      WHERE issue_url = $1 OR pr_url = $2
      ORDER BY (issue_url = $1 AND pr_url = $2) DESC, created_at ASC
      LIMIT 1
    `,
    [issueUrl, prUrl],
  );
  const row = result.rows[0];
  if (!row) return null;
  const issueMatches = row.issue_url === issueUrl;
  const prMatches = row.pr_url === prUrl;
  return {
    id: row.id,
    issueUrl: row.issue_url,
    prUrl: row.pr_url,
    match: issueMatches && prMatches
      ? "both"
      : issueMatches
        ? "issue"
        : "pull_request",
  };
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

  const duplicate = await findDuplicateCase(input.issueUrl, input.prUrl);
  if (duplicate) throw new DuplicateCaseError(duplicate);

  const requestRef = createHash("sha256")
    .update(`${input.user.privyId}:${input.prUrl}`)
    .digest("hex");
  const address = contractAddress();
  const inserted = await db().query(
    `
      INSERT INTO cases (
        user_id, request_ref, issue_url, pr_url, repo, contract_address,
        bounty_tier, bounty_amount, status, preview
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'submitting', $9)
      ON CONFLICT DO NOTHING
      RETURNING *
    `,
    [
      input.user.id,
      requestRef,
      input.issueUrl,
      input.prUrl,
      input.repo,
      address,
      input.bountyTier,
      input.bountyAmount.toString(),
      JSON.stringify(input.preview),
    ],
  );
  if (!inserted.rows[0]) {
    const concurrentDuplicate = await findDuplicateCase(
      input.issueUrl,
      input.prUrl,
    );
    if (concurrentDuplicate) {
      throw new DuplicateCaseError(concurrentDuplicate);
    }
    throw new Error("The case could not be opened because the records changed.");
  }
  const localId = inserted.rows[0].id as string;

  try {
    const filingTx = await writeCourt(
      "file_case",
      [
        requestRef,
        input.issueUrl,
        input.prUrl,
        input.bountyTier,
        input.bountyAmount,
      ],
      address,
    );
    await db().query(
      `
        UPDATE cases
        SET filing_tx = $2, status = 'filing', updated_at = now()
        WHERE id = $1
      `,
      [localId, filingTx],
    );
    await waitAccepted(filingTx);
    const chainCaseId = Number(
      await readCourt<number>("get_pr_case", [input.prUrl], address),
    );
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

    await startReview(localId, chainCaseId, address);
  } catch (error) {
    const message = friendlyError(error);
    await db().query(
      `
        UPDATE cases
        SET status = 'failed', error = $2, updated_at = now()
        WHERE id = $1
      `,
      [localId, message],
    );
    throw new Error(message);
  }
  const saved = await getCaseById(localId);
  if (!saved) throw new Error("Case persistence failed");
  return saved;
}

export async function syncCourtCase(id: string): Promise<CourtCase | null> {
  let local = await getCaseById(id);
  if (!local) return null;
  if (local.error) {
    const normalizedError = friendlyError(local.error);
    if (normalizedError !== local.error) {
      await db().query(
        "UPDATE cases SET error = $2, updated_at = now() WHERE id = $1",
        [id, normalizedError],
      );
      local = { ...local, error: normalizedError };
    }
  }
  try {
    const address = caseContractAddress(local.contractAddress);
    if (!local.contractAddress) {
      await db().query(
        "UPDATE cases SET contract_address = $2, updated_at = now() WHERE id = $1 AND contract_address IS NULL",
        [id, address],
      );
      local = { ...local, contractAddress: address };
    }
    const age = Date.now() - Date.parse(local.updatedAt);
    if (age > 2 * 60 * 1000 && local.status === "dispatching") {
      await db().query(
        "UPDATE cases SET status = 'filed', updated_at = now() WHERE id = $1 AND status = 'dispatching'",
        [id],
      );
      local = (await getCaseById(id)) ?? local;
    }
    if (age > 10 * 60 * 1000 && local.status === "retrying") {
      await db().query(
        "UPDATE cases SET status = 'failed', error = $2, updated_at = now() WHERE id = $1 AND status = 'retrying'",
        [id, "The retry worker stopped before submitting a review. Try again."],
      );
      local = (await getCaseById(id)) ?? local;
    }
    if (local.filingTx && !local.chainCaseId && ["submitting", "filing"].includes(local.status)) {
      const filing = (await transactionState(
        local.filingTx as `0x${string}`,
      )) as ReviewTransaction;
      if (isDecidedReviewTransaction(filing)) {
        if (filing.txExecutionResultName === "FINISHED_WITH_ERROR") {
          await db().query(
            "UPDATE cases SET status = 'failed', error = $2, updated_at = now() WHERE id = $1",
            [id, "The filing transaction failed before the case reached GenLayer."],
          );
        } else {
        const chainCaseId = Number(
          await readCourt<number>("get_pr_case", [local.prUrl], address),
        );
        if (Number.isSafeInteger(chainCaseId) && chainCaseId > 0) {
          await db().query(
            "UPDATE cases SET chain_case_id = $2, status = 'filed', updated_at = now() WHERE id = $1",
            [id, chainCaseId],
          );
          local = (await getCaseById(id)) ?? local;
        }
        }
      }
    }
    if (local.chainCaseId && local.status === "filed") {
      await startReview(id, local.chainCaseId, address);
      local = (await getCaseById(id)) ?? local;
    }
    if (local.chainCaseId && local.status === "appealed") {
      await syncAppealLifecycle<ChainCase>({
        caseId: id,
        chainCaseId: local.chainCaseId,
        dependencies: {
          getLatestAppeal,
          pollTransaction: async (hash) =>
            (await transactionState(hash)) as ReviewTransaction,
          readRuling: async (chainCaseId) =>
            readCourt<ChainCase>("get_case", [chainCaseId], address),
          markAppeal: async (appealId, status, error) => {
            await db().query(
              "UPDATE appeals SET status = $2, error = $3 WHERE id = $1",
              [appealId, status, error ?? null],
            );
          },
          saveRuling: (chain) => saveRuling(id, chain),
          restoreOriginalRuling: async () => {
            await db().query(
              "UPDATE cases SET status = 'ruled', error = NULL, updated_at = now() WHERE id = $1",
              [id],
            );
          },
        },
      });
    }
    if (local.chainCaseId && local.adjudicationTx && local.status === "reviewing") {
      const review = (await transactionState(
        local.adjudicationTx as `0x${string}`,
      )) as ReviewTransaction;
      if (isDecidedReviewTransaction(review)) {
        if (
          review.txExecutionResultName === "FINISHED_WITH_ERROR" ||
          review.statusName === "CANCELED" ||
          review.statusName === "VALIDATORS_TIMEOUT" ||
          review.statusName === "LEADER_TIMEOUT" ||
          review.statusName === "UNDETERMINED"
        ) {
          await db().query(
            "UPDATE cases SET status = 'failed', error = $2, updated_at = now() WHERE id = $1 AND status = 'reviewing'",
            [id, reviewFailureMessage(review)],
          );
        } else {
          const chain = await readCourt<ChainCase>(
            "get_case",
            [local.chainCaseId],
            address,
          );
          if (chain.exists && chain.verdict) await saveRuling(id, chain);
          else {
            await db().query(
              "UPDATE cases SET status = 'failed', error = $2, updated_at = now() WHERE id = $1",
              [id, "The review transaction finished without a ruling. It is ready to retry."],
            );
          }
        }
      }
    }
  } catch {
    return local;
  }
  return getCaseById(id);
}

export async function retryCourtCase(input: {
  user: AuthUser;
  caseId: string;
}): Promise<CourtCase> {
  await ensureDb();
  const local = await syncCourtCase(input.caseId);
  if (!local || local.userId !== input.user.id) throw new Error("Case not found");
  if (local.status === "ruled") return local;
  if (local.status !== "failed") throw new Error("This case is already being processed");
  if (local.reviewAttempts >= 8) throw new Error("This case has reached its retry limit");

  const claimed = await db().query(
    `
      UPDATE cases SET status = 'retrying', error = NULL, updated_at = now()
      WHERE id = $1 AND status = 'failed'
      RETURNING *
    `,
    [input.caseId],
  );
  if (!claimed.rows[0]) throw new Error("The review is already being restarted");

  try {
    const address = caseContractAddress(local.contractAddress);
    const chainCaseId = local.chainCaseId ?? Number(
      await readCourt<number>("get_pr_case", [local.prUrl], address),
    );
    if (!Number.isSafeInteger(chainCaseId) || chainCaseId <= 0) {
      throw new Error("The filed case could not be located on GenLayer");
    }
    const chain = await readCourt<ChainCase>("get_case", [chainCaseId], address);
    if (chain.exists && chain.verdict) {
      await saveRuling(input.caseId, chain);
    } else if (chain.status === "filed") {
      await db().query(
        "UPDATE cases SET chain_case_id = $2, status = 'filed', updated_at = now() WHERE id = $1",
        [input.caseId, chainCaseId],
      );
      await startReview(input.caseId, chainCaseId, address);
    } else {
      throw new Error("The contract case is not ready for another review");
    }
  } catch (error) {
    const message = friendlyError(error);
    await db().query(
      "UPDATE cases SET status = 'failed', error = $2, updated_at = now() WHERE id = $1",
      [input.caseId, message],
    );
    throw new Error(message);
  }
  const saved = await getCaseById(input.caseId);
  if (!saved) throw new Error("Case persistence failed");
  return saved;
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
