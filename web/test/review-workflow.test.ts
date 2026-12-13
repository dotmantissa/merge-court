import assert from "node:assert/strict";
import test from "node:test";

import {
  evaluateReviewEligibility,
  issueDigest,
  reviewNeedsResumeAfterOverride,
  reviewOutcome,
  retryDelaySeconds,
  shouldPublishTerminalFailure,
  terminalFailureDisposition,
} from "../src/lib/review-workflow.ts";
import type { ReviewIssueResult } from "../src/lib/types.ts";

const pull = {
  headSha: "a".repeat(40),
  state: "open",
  draft: false,
  merged: false,
};

const issue = (number: number, state = "open") => ({
  number,
  url: `https://github.com/acme/widgets/issues/${number}`,
  state,
  title: `Issue ${number}`,
});

function issueResult(
  number: number,
  verdict: ReviewIssueResult["verdict"],
  confidence = 90,
): ReviewIssueResult {
  return {
    issueUrl: `https://github.com/acme/widgets/issues/${number}`,
    number,
    verdict,
    confidence,
    issueFit: 80,
    codeQuality: 80,
    tests: 80,
    originality: 80,
    engagement: 80,
    reasonCode: verdict === "FULL" ? "RESOLVES_ISSUE" : "PARTIAL_FIX",
    duplicateOf: "",
    summary: `Result for #${number}`,
    findings: [`Finding for #${number}`],
  };
}

test("links only open issues and creates a stable digest", () => {
  const first = evaluateReviewEligibility({
    jobHeadSha: pull.headSha,
    pull,
    linkedIssues: [issue(2), issue(1, "closed"), issue(1)],
    maxIssues: 10,
  });
  const second = evaluateReviewEligibility({
    jobHeadSha: pull.headSha.toUpperCase(),
    pull,
    linkedIssues: [issue(1), issue(2)],
    maxIssues: 10,
  });

  assert.equal(first.kind, "eligible");
  assert.equal(second.kind, "eligible");
  assert.deepEqual(first.issueUrls, [
    "https://github.com/acme/widgets/issues/1",
    "https://github.com/acme/widgets/issues/2",
  ]);
  assert.equal(first.issueDigest, second.issueDigest);
  assert.equal(
    issueDigest(first.issueUrls),
    issueDigest([...first.issueUrls].reverse()),
  );
});

test("a stale head is superseded rather than reviewed", () => {
  const result = evaluateReviewEligibility({
    jobHeadSha: "b".repeat(40),
    pull,
    linkedIssues: [issue(1)],
    maxIssues: 10,
  });
  assert.equal(result.kind, "superseded");
  if (result.kind === "superseded") assert.equal(result.reason, "stale_head");
});

test("missing, closed, and excessive issue links produce successful skips", () => {
  const noLinks = evaluateReviewEligibility({
    jobHeadSha: pull.headSha,
    pull,
    linkedIssues: [],
    maxIssues: 10,
  });
  const closed = evaluateReviewEligibility({
    jobHeadSha: pull.headSha,
    pull,
    linkedIssues: [issue(1, "closed")],
    maxIssues: 10,
  });
  const excessive = evaluateReviewEligibility({
    jobHeadSha: pull.headSha,
    pull,
    linkedIssues: Array.from({ length: 11 }, (_, index) => issue(index + 1)),
    maxIssues: 10,
  });

  assert.equal(noLinks.kind, "skip");
  assert.equal(closed.kind, "skip");
  assert.equal(excessive.kind, "skip");
  if (noLinks.kind === "skip") assert.equal(noLinks.reason, "no_linked_issues");
  if (closed.kind === "skip") assert.equal(closed.reason, "no_open_issues");
  if (excessive.kind === "skip") {
    assert.equal(excessive.reason, "too_many_open_issues");
  }
});

test("the check passes only when every issue is FULL", () => {
  const passed = reviewOutcome([issueResult(1, "FULL"), issueResult(2, "FULL", 80)]);
  const failed = reviewOutcome([issueResult(1, "FULL"), issueResult(2, "PARTIAL")]);

  assert.equal(passed.passed, true);
  assert.equal(passed.confidence, 85);
  assert.equal(failed.passed, false);
  assert.match(failed.summary, /does not fully resolve/);
  assert.deepEqual(failed.findings, ["#1: Finding for #1", "#2: Finding for #2"]);
});

test("retry delays back off and are capped", () => {
  assert.equal(retryDelaySeconds(1), 30);
  assert.equal(retryDelaySeconds(2), 60);
  assert.equal(retryDelaySeconds(20), 3600);
});

test("override removal resumes unfinished reviews without clobbering final results", () => {
  assert.equal(
    reviewNeedsResumeAfterOverride({ status: "queued", passed: null }),
    true,
  );
  assert.equal(
    reviewNeedsResumeAfterOverride({ status: "running", passed: null }),
    true,
  );
  assert.equal(
    reviewNeedsResumeAfterOverride({ status: "action_required", passed: null }),
    true,
  );
  assert.equal(
    reviewNeedsResumeAfterOverride({ status: "overridden", passed: null }),
    true,
  );
  assert.equal(
    reviewNeedsResumeAfterOverride({ status: "passed", passed: true }),
    false,
  );
  assert.equal(
    reviewNeedsResumeAfterOverride({ status: "skipped", passed: null }),
    false,
  );

  assert.equal(shouldPublishTerminalFailure({ status: "queued" }), true);
  assert.equal(shouldPublishTerminalFailure({ status: "running" }), true);
  assert.equal(shouldPublishTerminalFailure({ status: "passed" }), false);
  assert.equal(shouldPublishTerminalFailure({ status: "overridden" }), false);

  assert.equal(terminalFailureDisposition({ status: "queued" }), "action_required");
  assert.equal(terminalFailureDisposition({ status: "running" }), "action_required");
  assert.equal(terminalFailureDisposition({ status: "passed" }), "publish");
  assert.equal(terminalFailureDisposition({ status: "failed" }), "publish");
  assert.equal(terminalFailureDisposition({ status: "skipped" }), "none");
  assert.equal(terminalFailureDisposition({ status: "overridden" }), "none");
});
