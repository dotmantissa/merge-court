import { createHash } from "node:crypto";

import type {
  GitHubReview,
  ReviewIssueResult,
  ReviewStatus,
  Verdict,
} from "@/lib/types";

export type PullRequestSnapshot = {
  headSha: string;
  state: string;
  draft: boolean;
  merged: boolean;
};

export type LinkedIssueSnapshot = {
  number: number;
  url: string;
  state: string;
  title?: string;
};

export type EligibleReview = {
  kind: "eligible";
  issues: LinkedIssueSnapshot[];
  issueUrls: string[];
  issueDigest: string;
};

export type SkippedReview = {
  kind: "skip";
  status: Extract<ReviewStatus, "skipped">;
  reason:
    | "no_linked_issues"
    | "no_open_issues"
    | "too_many_open_issues";
  summary: string;
  issues: LinkedIssueSnapshot[];
  issueUrls: string[];
  issueDigest: string;
};

export type SupersededReview = {
  kind: "superseded";
  status: Extract<ReviewStatus, "superseded">;
  reason: "stale_head" | "closed" | "merged" | "draft";
  summary: string;
  issues: LinkedIssueSnapshot[];
  issueUrls: string[];
  issueDigest: string;
};

export type ReviewEligibility = EligibleReview | SkippedReview | SupersededReview;

export function canonicalIssueUrls(issues: LinkedIssueSnapshot[]): string[] {
  return [...new Set(issues.map((issue) => normalizeGitHubUrl(issue.url)))]
    .filter(Boolean)
    .sort((left, right) => issueNumber(left) - issueNumber(right));
}

export function issueDigest(issueUrls: string[], suffix = ""): string {
  return createHash("sha256")
    .update(JSON.stringify([...issueUrls].map(normalizeGitHubUrl).sort()) + suffix)
    .digest("hex");
}

export function evaluateReviewEligibility(input: {
  jobHeadSha: string;
  pull: PullRequestSnapshot;
  linkedIssues: LinkedIssueSnapshot[];
  maxIssues: number;
}): ReviewEligibility {
  const issues = dedupeIssues(input.linkedIssues);
  const issueUrls = canonicalIssueUrls(issues);
  const digest = issueDigest(
    issueUrls,
    `:${input.pull.state}:${input.pull.draft ? "draft" : "ready"}`,
  );

  if (input.pull.headSha.toLowerCase() !== input.jobHeadSha.toLowerCase()) {
    return {
      kind: "superseded",
      status: "superseded",
      reason: "stale_head",
      summary: "A newer pull request head replaced this review before it finished.",
      issues,
      issueUrls,
      issueDigest: digest,
    };
  }
  if (input.pull.merged) {
    return {
      kind: "superseded",
      status: "superseded",
      reason: "merged",
      summary: "The pull request was merged before the check completed.",
      issues,
      issueUrls,
      issueDigest: digest,
    };
  }
  if (input.pull.state.toLowerCase() !== "open") {
    return {
      kind: "superseded",
      status: "superseded",
      reason: "closed",
      summary: "The pull request closed before the check completed.",
      issues,
      issueUrls,
      issueDigest: digest,
    };
  }
  if (input.pull.draft) {
    return {
      kind: "superseded",
      status: "superseded",
      reason: "draft",
      summary: "The pull request moved back to draft before the check completed.",
      issues,
      issueUrls,
      issueDigest: digest,
    };
  }
  if (issues.length === 0) {
    return {
      kind: "skip",
      status: "skipped",
      reason: "no_linked_issues",
      summary:
        "No closing issue is linked to this pull request. Link an open issue and push a new commit when it is ready for review.",
      issues,
      issueUrls,
      issueDigest: digest,
    };
  }

  const openIssues = issues.filter((issue) => issue.state.toLowerCase() === "open");
  if (openIssues.length === 0) {
    return {
      kind: "skip",
      status: "skipped",
      reason: "no_open_issues",
      summary:
        "Every linked issue is already closed. Merge Court only reviews pull requests against open issues.",
      issues,
      issueUrls,
      issueDigest: digest,
    };
  }
  if (openIssues.length > input.maxIssues) {
    return {
      kind: "skip",
      status: "skipped",
      reason: "too_many_open_issues",
      summary: `This pull request links ${openIssues.length} open issues. Merge Court reviews at most ${input.maxIssues} issues per pull request.`,
      issues,
      issueUrls: canonicalIssueUrls(openIssues),
      issueDigest: digest,
    };
  }
  return {
    kind: "eligible",
    issues: openIssues,
    issueUrls: canonicalIssueUrls(openIssues),
    issueDigest: digest,
  };
}

export function reviewOutcome(issues: ReviewIssueResult[]): {
  passed: boolean;
  confidence: number;
  summary: string;
  findings: string[];
} {
  const passed =
    issues.length > 0 &&
    issues.every((issue) => issue.verdict === "FULL");
  const confidence =
    issues.length === 0
      ? 0
      : Math.round(
          issues.reduce((total, issue) => total + clamp(issue.confidence), 0) /
            issues.length,
        );
  const failures = issues.filter((issue) => issue.verdict !== "FULL");
  const summary = passed
    ? `The pull request fully resolves ${issues.length === 1 ? "the linked issue" : `all ${issues.length} linked issues`}.`
    : failures.length === 0
      ? "No issue-result rows were returned by the court."
      : `The pull request does not fully resolve ${failures.length} of ${issues.length} linked issue${issues.length === 1 ? "" : "s"}.`;
  const findings = issues.flatMap((issue) =>
    issue.findings.map((finding) => `#${issue.number}: ${finding}`),
  );
  return { passed, confidence, summary, findings };
}

export function verdictLabel(verdict: Verdict): string {
  if (verdict === "FULL") return "Resolved";
  if (verdict === "PARTIAL") return "Partial";
  if (verdict === "DUPLICATE") return "Duplicate";
  return "Not resolved";
}

export function retryDelaySeconds(attempts: number): number {
  const exponent = Math.max(0, Math.min(7, attempts - 1));
  return Math.min(60 * 60, 30 * 2 ** exponent);
}

export function reviewNeedsResumeAfterOverride(
  review: Pick<GitHubReview, "status" | "passed">,
): boolean {
  return (
    review.passed === null &&
    ["queued", "running", "action_required", "overridden"].includes(
      review.status,
    )
  );
}

export type TerminalFailureDisposition =
  | "action_required"
  | "publish"
  | "none";

export function terminalFailureDisposition(
  review: Pick<GitHubReview, "status">,
): TerminalFailureDisposition {
  if (review.status === "queued" || review.status === "running") {
    return "action_required";
  }
  if (review.status === "passed" || review.status === "failed") {
    return "publish";
  }
  return "none";
}

export function shouldPublishTerminalFailure(
  review: Pick<GitHubReview, "status">,
): boolean {
  return terminalFailureDisposition(review) === "action_required";
}

export function isTransientWorkerError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return (
    message.includes("[TRANSIENT]") ||
    /timed? out|timeout|temporar|rate limit|secondary rate|ECONN|ENOTFOUND|EAI_AGAIN|socket hang up|fetch failed|connection (?:terminated|reset|refused)|server closed the connection|HTTP 5\d\d/i.test(
      message,
    )
  );
}

function dedupeIssues(issues: LinkedIssueSnapshot[]): LinkedIssueSnapshot[] {
  const byUrl = new Map<string, LinkedIssueSnapshot>();
  for (const issue of issues) {
    const url = normalizeGitHubUrl(issue.url);
    const number = Number(issue.number);
    if (!url || !Number.isSafeInteger(number) || number <= 0) continue;
    byUrl.set(url, { ...issue, number, url });
  }
  return [...byUrl.values()].sort((left, right) => left.number - right.number);
}

function normalizeGitHubUrl(url: string): string {
  return url.trim().toLowerCase().replace(/\/+$/, "");
}

function issueNumber(url: string): number {
  const match = url.match(/\/issues\/([0-9]+)$/);
  return match ? Number(match[1]) : Number.MAX_SAFE_INTEGER;
}

function clamp(value: number): number {
  return Math.max(0, Math.min(100, Number.isFinite(value) ? value : 0));
}
