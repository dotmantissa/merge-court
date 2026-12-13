import assert from "node:assert/strict";
import test from "node:test";

import {
  renderCheckRun,
  renderStickyComment,
} from "../src/lib/review-renderer.ts";
import type { GitHubReview } from "../src/lib/types.ts";

const baseReview: GitHubReview = {
  id: "review-1",
  installationId: 1,
  repoId: 2,
  repo: "acme/widgets",
  prNumber: 7,
  prUrl: "https://github.com/acme/widgets/pull/7",
  headSha: "a".repeat(40),
  issueUrls: ["https://github.com/acme/widgets/issues/3"],
  issueDigest: "digest",
  status: "passed",
  passed: true,
  confidence: 91,
  contributor: "octavia",
  summary: "The parser now handles empty records and includes regression tests.",
  findings: ["The empty input branch is covered by a test."],
  issues: [
    {
      issueUrl: "https://github.com/acme/widgets/issues/3",
      number: 3,
      verdict: "FULL",
      confidence: 91,
      issueFit: 95,
      codeQuality: 88,
      tests: 90,
      originality: 84,
      engagement: 80,
      reasonCode: "RESOLVES_ISSUE",
      duplicateOf: "",
      summary: "The requested parser behavior is implemented.",
      findings: ["The empty input branch is covered by a test."],
    },
  ],
  evidence: {},
  evidenceDigest: "b".repeat(64),
  checkRunId: 12,
  stickyCommentId: 13,
  chainReviewId: 4,
  filingTx: `0x${"1".repeat(64)}`,
  adjudicationTx: `0x${"2".repeat(64)}`,
  overrideActor: null,
  overrideAt: null,
  error: null,
  createdAt: "2026-01-01T00:00:00Z",
  updatedAt: "2026-01-01T00:00:00Z",
};

test("a passing review completes the required check successfully", () => {
  const check = renderCheckRun(baseReview, "https://merge.example/reviews/review-1");
  assert.equal(check.status, "completed");
  assert.equal(check.conclusion, "success");
  assert.match(check.text ?? "", /Issue fit 95/);
  assert.equal(check.detailsUrl, "https://merge.example/reviews/review-1");
});

test("a non-full review fails and skipped or superseded checks are neutral", () => {
  assert.equal(
    renderCheckRun(
      { ...baseReview, status: "failed", passed: false },
      "https://merge.example/reviews/review-1",
    ).conclusion,
    "failure",
  );
  assert.equal(
    renderCheckRun(
      { ...baseReview, status: "skipped", passed: null },
      "https://merge.example/reviews/review-1",
    ).conclusion,
    "success",
  );
  assert.equal(
    renderCheckRun(
      { ...baseReview, status: "superseded", passed: null },
      "https://merge.example/reviews/review-1",
    ).conclusion,
    "neutral",
  );
  assert.equal(
    renderCheckRun(
      { ...baseReview, status: "action_required", passed: null },
      "https://merge.example/reviews/review-1",
    ).conclusion,
    "action_required",
  );
});

test("the sticky comment carries the issue table and public ruling link", () => {
  const comment = renderStickyComment({
    ...baseReview,
    overrideActor: "maintainer",
    status: "overridden",
  });
  assert.match(comment, /### Merge Court: Overridden/);
  assert.match(comment, /\[#3\]\(https:\/\/github\.com\/acme\/widgets\/issues\/3\)/);
  assert.match(comment, /GenLayer ruling: `4`/);
  assert.match(comment, /Override recorded by @maintainer/);
  assert.match(comment, /\/reviews\/review-1/);
});
