import type { CheckRunInput } from "@/lib/github-app";
import type { GitHubReview } from "@/lib/types";
import { verdictLabel } from "@/lib/review-workflow";

export function renderCheckRun(
  review: GitHubReview,
  detailsUrl: string,
): CheckRunInput {
  if (review.status === "queued" || review.status === "running") {
    return {
      status: "in_progress",
      title: "Reviewing linked issues",
      summary: `Merge Court is evaluating ${review.issueUrls.length} linked issue${review.issueUrls.length === 1 ? "" : "s"} against this pull request.`,
      text: renderReviewDetails(review),
      detailsUrl,
    };
  }
  if (review.status === "overridden") {
    return {
      status: "completed",
      conclusion: "success",
      title: "Maintainer override applied",
      summary: `A maintainer overrode the court result${review.overrideActor ? ` on behalf of @${review.overrideActor}` : ""}.`,
      text: renderReviewDetails(review),
      detailsUrl,
    };
  }
  if (review.status === "skipped") {
    return {
      status: "completed",
      conclusion: "success",
      title: "Review skipped",
      summary: review.summary || "No eligible open issue is linked to this pull request.",
      text: renderReviewDetails(review),
      detailsUrl,
    };
  }
  if (review.status === "action_required") {
    return {
      status: "completed",
      conclusion: "action_required",
      title: "Merge Court could not finish",
      summary: review.error || review.summary || "The review needs a manual retry.",
      text: renderReviewDetails(review),
      detailsUrl,
    };
  }
  if (review.status === "superseded" || review.status === "cancelled") {
    return {
      status: "completed",
      conclusion: "neutral",
      title: review.status === "superseded" ? "Review superseded" : "Review cancelled",
      summary: "A newer pull request state replaced this review.",
      text: renderReviewDetails(review),
      detailsUrl,
    };
  }
  const passed = review.status === "passed" && review.passed === true;
  return {
    status: "completed",
    conclusion: passed ? "success" : "failure",
    title: passed ? "Resolves every linked issue" : "Does not resolve every linked issue",
    summary: review.summary || "Merge Court completed its review.",
    text: renderReviewDetails(review),
    detailsUrl,
  };
}

export function renderStickyComment(review: GitHubReview): string {
  const verdict =
    review.status === "overridden"
      ? "Overridden"
      : review.status === "skipped"
        ? "Skipped"
        : review.status === "superseded" || review.status === "cancelled"
          ? "Superseded"
          : review.passed === true
            ? "Passed"
            : "Not passed";
  const lines = [
    `### Merge Court: ${verdict}`,
    "",
    review.summary || "No summary was recorded.",
  ];
  if (review.issues.length > 0) {
    lines.push(
      "",
      "| Issue | Verdict | Confidence |",
      "| --- | --- | --- |",
    );
    for (const issue of review.issues) {
      lines.push(
        `| [#${issue.number}](${issue.issueUrl}) | ${verdictLabel(issue.verdict)} | ${issue.confidence}% |`,
      );
    }
  }
  if (review.findings.length > 0) {
    lines.push("", "**Findings**");
    for (const finding of review.findings.slice(0, 6)) {
      lines.push(`- ${finding}`);
    }
  }
  if (review.overrideActor) {
    lines.push("", `Override recorded by @${review.overrideActor}.`);
  }
  if (review.chainReviewId) {
    lines.push(
      "",
      `GenLayer ruling: \`${review.chainReviewId}\`${review.adjudicationTx ? ` · \`${review.adjudicationTx}\`` : ""}`,
    );
  }
  lines.push(
    "",
    `[Open the full ruling](${reviewPublicUrl(review)})`,
    review.error ? `\n> ${review.error}` : "",
  );
  return lines.filter((line, index, all) => line !== "" || all[index - 1] !== "").join("\n");
}

function renderReviewDetails(review: GitHubReview): string {
  const lines = [
    `Pull request: ${review.prUrl}`,
    `Head SHA: \`${review.headSha}\``,
    `Linked issues: ${review.issueUrls.length}`,
  ];
  for (const issue of review.issues) {
    lines.push(
      "",
      `### #${issue.number} — ${verdictLabel(issue.verdict)}`,
      issue.summary,
      "",
      `Issue fit ${issue.issueFit} · Code quality ${issue.codeQuality} · Tests ${issue.tests} · Originality ${issue.originality} · Engagement ${issue.engagement}`,
    );
    for (const finding of issue.findings.slice(0, 6)) {
      lines.push(`- ${finding}`);
    }
  }
  if (review.evidenceDigest) {
    lines.push("", `Evidence digest: \`${review.evidenceDigest}\``);
  }
  return lines.join("\n");
}

function reviewPublicUrl(review: GitHubReview): string {
  const base = process.env.PUBLIC_APP_URL?.trim().replace(/\/+$/, "");
  return `${base || "http://127.0.0.1:3000"}/reviews/${review.id}`;
}
