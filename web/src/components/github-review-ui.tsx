"use client";

import {
  ArrowUpRight,
  CheckCircle2,
  CircleAlert,
  CircleDashed,
  Clock3,
  GitPullRequest,
  ShieldCheck,
  SkipForward,
} from "lucide-react";
import Link from "next/link";

import { formatDate } from "@/components/court-ui";
import type { PublicGitHubReview } from "@/lib/public-review";

const labels: Record<string, string> = {
  queued: "Queued",
  running: "Reviewing",
  passed: "Passed",
  failed: "Not passed",
  skipped: "Skipped",
  action_required: "Needs retry",
  superseded: "Superseded",
  overridden: "Overridden",
  cancelled: "Cancelled",
};

export function reviewStatusLabel(status: string): string {
  return labels[status] ?? status;
}

export function ReviewStatusBadge({ status }: { status: string }) {
  const Icon =
    status === "passed" || status === "overridden"
      ? CheckCircle2
      : status === "failed" || status === "action_required"
        ? CircleAlert
        : status === "skipped"
          ? SkipForward
          : status === "running" || status === "queued"
            ? CircleDashed
            : status === "superseded" || status === "cancelled"
              ? ShieldCheck
              : Clock3;
  return (
    <span className={`status-badge review-status-${status}`}>
      <Icon size={14} />
      {reviewStatusLabel(status)}
    </span>
  );
}

export function ReviewRow({ review }: { review: PublicGitHubReview }) {
  return (
    <Link className="case-row review-row" href={`/reviews/${review.id}`}>
      <div className="case-main">
        <div className="case-repo">
          <GitPullRequest size={15} />
          <span>{review.repo}</span>
          <span className="case-number">PR #{review.prNumber}</span>
        </div>
        <h3>
          {review.passed
            ? `Resolves all ${review.issueUrls.length === 1 ? "linked issue" : "linked issues"}`
            : review.status === "skipped"
              ? "Review skipped"
              : review.status === "running" || review.status === "queued"
                ? "Review in progress"
                : "Does not pass the issue-resolution check"}
        </h3>
        <p>{review.summary || "GenLayer is assembling the evidence record."}</p>
      </div>
      <div className="case-meta review-meta">
        <ReviewStatusBadge status={review.status} />
        <div className="review-metric">
          <span>{review.issueUrls.length}</span>
          <small>issue{review.issueUrls.length === 1 ? "" : "s"}</small>
        </div>
        <div className="review-metric">
          <span>{review.confidence}%</span>
          <small>confidence</small>
        </div>
        <time dateTime={review.createdAt}>{formatDate(review.createdAt)}</time>
        <ArrowUpRight className="row-arrow" size={18} />
      </div>
    </Link>
  );
}
