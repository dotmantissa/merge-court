import assert from "node:assert/strict";
import test from "node:test";

import { publicReview } from "../src/lib/public-review.ts";
import type { GitHubReview } from "../src/lib/types.ts";

test("public review responses omit installation and GitHub object identifiers", () => {
  const review: GitHubReview = {
    id: "review-1",
    installationId: 123,
    repoId: 456,
    repo: "acme/widgets",
    prNumber: 7,
    prUrl: "https://github.com/acme/widgets/pull/7",
    headSha: "a".repeat(40),
    issueUrls: ["https://github.com/acme/widgets/issues/2"],
    issueDigest: "digest",
    status: "passed",
    passed: true,
    confidence: 90,
    contributor: "octavia",
    summary: "Resolved.",
    findings: [],
    issues: [],
    evidence: {},
    evidenceDigest: "",
    checkRunId: 789,
    stickyCommentId: 1011,
    chainReviewId: 4,
    filingTx: null,
    adjudicationTx: null,
    overrideActor: null,
    overrideAt: null,
    error: null,
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-01T00:00:00Z",
  };
  const published = publicReview(review);
  assert.equal("installationId" in published, false);
  assert.equal("repoId" in published, false);
  assert.equal("checkRunId" in published, false);
  assert.equal("stickyCommentId" in published, false);
  assert.equal(published.chainReviewId, 4);
});
