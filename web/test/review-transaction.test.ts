import assert from "node:assert/strict";
import test from "node:test";

import {
  syncAppealLifecycle,
  type AppealChainRuling,
  type StoredAppeal,
} from "../src/lib/appeal-lifecycle.ts";
import {
  appealFailureMessage,
  appealResolution,
  isDecidedReviewTransaction,
  reviewFailureMessage,
} from "../src/lib/review-transaction.ts";

function encodedResult(message: string) {
  return Buffer.from(`\u0001${message}`).toString("base64");
}

test("recognizes decided GenLayer statuses by name and number", () => {
  for (const statusName of [
    "ACCEPTED",
    "UNDETERMINED",
    "FINALIZED",
    "CANCELED",
    "VALIDATORS_TIMEOUT",
    "LEADER_TIMEOUT",
  ]) {
    assert.equal(isDecidedReviewTransaction({ statusName }), true);
  }
  assert.equal(isDecidedReviewTransaction({ statusName: "COMMITTING" }), false);
  assert.equal(isDecidedReviewTransaction({ status: 7 }), true);
});

test("turns a transient validator error into a retry message", () => {
  const message = reviewFailureMessage({
    statusName: "FINALIZED",
    consensus_data: {
      validators: [
        {
          vote: "agree",
          execution_result: "ERROR",
          result: encodedResult("[TRANSIENT] GitHub is temporarily unavailable"),
        },
      ],
    },
  });

  assert.match(message, /GitHub was temporarily unavailable/);
  assert.match(message, /safe to retry/);
});

test("reports timeout and execution failures", () => {
  assert.match(
    reviewFailureMessage({ statusName: "VALIDATORS_TIMEOUT" }),
    /timed out/,
  );
  assert.match(
    reviewFailureMessage({
      statusName: "FINALIZED",
      txExecutionResultName: "FINISHED_WITH_ERROR",
    }),
    /stopped before a ruling/,
  );
});

test("tracks an appeal from processing through success or failure", () => {
  assert.equal(
    appealResolution({ statusName: "APPEAL_COMMITTING" }),
    "pending",
  );
  assert.equal(
    appealResolution({
      statusName: "FINALIZED",
      txExecutionResultName: "FINISHED_WITH_RETURN",
    }),
    "succeeded",
  );
  assert.equal(
    appealResolution({
      statusName: "VALIDATORS_TIMEOUT",
      txExecutionResultName: "FINISHED_WITH_RETURN",
    }),
    "failed",
  );
  assert.match(
    appealFailureMessage({ statusName: "VALIDATORS_TIMEOUT" }),
    /original ruling remains in effect/,
  );
});

type Scenario = {
  appeal: StoredAppeal;
  caseStatus: "appealed" | "ruled";
  appealError: string | null;
  polledHashes: string[];
  rulingReads: number[];
  appealUpdates: Array<{
    id: string;
    status: StoredAppeal["status"];
    error?: string;
  }>;
  savedRuling: AppealChainRuling | null;
  restored: boolean;
};

function scenario(transaction: Record<string, unknown>, chainRuling: AppealChainRuling) {
  const state: Scenario = {
    appeal: {
      id: "appeal-1",
      appealTx: "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      status: "submitted",
    },
    caseStatus: "appealed",
    appealError: null,
    polledHashes: [],
    rulingReads: [],
    appealUpdates: [],
    savedRuling: null,
    restored: false,
  };

  return {
    state,
    dependencies: {
      getLatestAppeal: async () => state.appeal,
      pollTransaction: async (hash: `0x${string}`) => {
        state.polledHashes.push(hash);
        return transaction;
      },
      readRuling: async (chainCaseId: number) => {
        state.rulingReads.push(chainCaseId);
        return chainRuling;
      },
      markAppeal: async (
        id: string,
        status: StoredAppeal["status"],
        error?: string,
      ) => {
        state.appealUpdates.push({ id, status, error });
        state.appeal = { ...state.appeal, status };
        state.appealError = error ?? null;
      },
      saveRuling: async (ruling: AppealChainRuling) => {
        state.savedRuling = ruling;
        state.caseStatus = "ruled";
      },
      restoreOriginalRuling: async () => {
        state.restored = true;
        state.caseStatus = "ruled";
      },
    },
  };
}

test("completes the stored appeal lifecycle and exits appealed state", async () => {
  const pending = scenario({ statusName: "APPEAL_COMMITTING" }, { exists: true });
  assert.equal(
    await syncAppealLifecycle({
      caseId: "case-1",
      chainCaseId: 42,
      dependencies: pending.dependencies,
    }),
    "pending",
  );
  assert.deepEqual(pending.state.polledHashes, [pending.state.appeal.appealTx]);
  assert.deepEqual(pending.state.rulingReads, []);
  assert.equal(pending.state.caseStatus, "appealed");
  assert.deepEqual(
    pending.state.appealUpdates.map(({ status }) => status),
    ["processing"],
  );

  const updatedRuling = {
    exists: true,
    verdict: "PARTIAL",
    payout_bps: 7500,
  };
  const success = scenario(
    {
      statusName: "FINALIZED",
      txExecutionResultName: "FINISHED_WITH_RETURN",
    },
    updatedRuling,
  );
  assert.equal(
    await syncAppealLifecycle({
      caseId: "case-1",
      chainCaseId: 42,
      dependencies: success.dependencies,
    }),
    "completed",
  );
  assert.deepEqual(success.state.polledHashes, [success.state.appeal.appealTx]);
  assert.deepEqual(success.state.rulingReads, [42]);
  assert.deepEqual(
    success.state.appealUpdates.map(({ status }) => status),
    ["processing", "completed"],
  );
  assert.deepEqual(success.state.savedRuling, updatedRuling);
  assert.equal(success.state.caseStatus, "ruled");
  assert.equal(success.state.restored, false);

  const failed = scenario(
    {
      statusName: "VALIDATORS_TIMEOUT",
      txExecutionResultName: "FINISHED_WITH_RETURN",
    },
    { exists: true, verdict: "FULL", payout_bps: 10000 },
  );
  assert.equal(
    await syncAppealLifecycle({
      caseId: "case-1",
      chainCaseId: 42,
      dependencies: failed.dependencies,
    }),
    "failed",
  );
  assert.deepEqual(failed.state.polledHashes, [failed.state.appeal.appealTx]);
  assert.deepEqual(failed.state.rulingReads, [42]);
  assert.deepEqual(
    failed.state.appealUpdates.map(({ status }) => status),
    ["processing", "failed"],
  );
  assert.match(failed.state.appealError ?? "", /original ruling remains in effect/);
  assert.equal(failed.state.savedRuling, null);
  assert.equal(failed.state.restored, true);
  assert.equal(failed.state.caseStatus, "ruled");
});
