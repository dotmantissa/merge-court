import assert from "node:assert/strict";
import test from "node:test";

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
