import assert from "node:assert/strict";
import test from "node:test";

import { jobMayRetry } from "../src/lib/review-worker.ts";
import type { ReviewJob } from "../src/lib/types.ts";

function job(attempts: number): ReviewJob {
  return {
    id: "job-1",
    deliveryId: null,
    kind: "review",
    installationId: 1,
    repoId: 2,
    repo: "acme/widgets",
    prNumber: 7,
    prUrl: "https://github.com/acme/widgets/pull/7",
    headSha: "a".repeat(40),
    action: "synchronize",
    actorLogin: null,
    payload: {},
    status: "leased",
    attempts,
    availableAt: "2026-01-01T00:00:00Z",
    leaseUntil: "2026-01-01T00:05:00Z",
    lastError: null,
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-01T00:00:00Z",
  };
}

test("transient worker failures retry until the attempt limit", () => {
  assert.equal(
    jobMayRetry(job(1), new Error("connection terminated unexpectedly")),
    true,
  );
  assert.equal(jobMayRetry(job(2), new Error("HTTP 503 from GitHub")), true);
  assert.equal(jobMayRetry(job(5), new Error("[TRANSIENT] try later")), true);
  assert.equal(jobMayRetry(job(6), new Error("[TRANSIENT] try later")), false);
});

test("expected and configuration failures stop immediately", () => {
  assert.equal(
    jobMayRetry(job(1), new Error("[EXPECTED] linked issue is not open")),
    false,
  );
  assert.equal(
    jobMayRetry(job(1), new Error("DATABASE_URL is not configured")),
    false,
  );
  assert.equal(
    jobMayRetry(
      job(1),
      new Error("GenLayer returned an invalid review identifier"),
    ),
    false,
  );
});

test("unknown external failures remain retryable", () => {
  assert.equal(
    jobMayRetry(job(1), new Error("GitHub returned an unexpected payload")),
    true,
  );
  assert.equal(jobMayRetry(job(1), "worker process was interrupted"), true);
});
