"use client";

import {
  ArrowUpRight,
  CheckCircle2,
  CircleAlert,
  CircleDashed,
  Clock3,
  Copy,
  FileCode2,
  Gavel,
  GitPullRequest,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import Link from "next/link";

import type { CourtCase, Verdict } from "@/lib/types";

const statusLabels: Record<string, string> = {
  submitting: "Preparing",
  filing: "Filing",
  filed: "Filed",
  reviewing: "In review",
  dispatching: "Starting review",
  retrying: "Restarting review",
  ruled: "Ruled",
  appealed: "Appealed",
  failed: "Needs attention",
  cancelled: "Cancelled",
};

export function statusLabel(status: string) {
  return statusLabels[status] ?? status;
}

export function verdictLabel(verdict: Verdict | null) {
  if (verdict === "FULL") return "Full payout";
  if (verdict === "PARTIAL") return "Partial payout";
  if (verdict === "REJECT") return "Rejected";
  if (verdict === "DUPLICATE") return "Duplicate";
  return "Awaiting ruling";
}

export function formatAmount(amount: string) {
  try {
    return BigInt(amount).toLocaleString("en-US");
  } catch {
    return amount;
  }
}

export function formatDate(value: string) {
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(new Date(value));
}

export function StatusBadge({
  status,
  verdict,
}: {
  status: string;
  verdict?: Verdict | null;
}) {
  const value = verdict ? verdictLabel(verdict) : statusLabel(status);
  const className = verdict
    ? `status-badge verdict-${verdict.toLowerCase()}`
    : `status-badge status-${status}`;
  const Icon =
    verdict === "FULL"
      ? CheckCircle2
      : verdict === "DUPLICATE"
        ? Copy
        : verdict === "REJECT" || status === "failed"
          ? CircleAlert
          : status === "reviewing" || status === "filing"
            ? CircleDashed
            : status === "appealed"
              ? Gavel
              : Clock3;

  return (
    <span className={className}>
      <Icon size={14} />
      {value}
    </span>
  );
}

export function CaseRow({ courtCase }: { courtCase: CourtCase }) {
  const preview = courtCase.preview;
  return (
    <Link className="case-row" href={`/cases/${courtCase.id}`}>
      <div className="case-main">
        <div className="case-repo">
          <GitPullRequest size={15} />
          <span>{courtCase.repo}</span>
          {courtCase.chainCaseId ? (
            <span className="case-number">Case {courtCase.chainCaseId}</span>
          ) : null}
        </div>
        <h3>{preview?.pull.title || `Pull request at ${courtCase.repo}`}</h3>
        <p>
          {preview
            ? `PR ${preview.pull.number} by ${preview.pull.author} answers issue ${preview.issue.number}`
            : "Live evidence is being assembled from GitHub."}
        </p>
      </div>
      <div className="case-meta">
        <StatusBadge
          status={courtCase.status}
          verdict={courtCase.verdict}
        />
        <div className="case-amount">
          <span>{formatAmount(courtCase.bountyAmount)}</span>
          <small>{courtCase.bountyTier.toLowerCase()} bounty</small>
        </div>
        <time dateTime={courtCase.createdAt}>
          {formatDate(courtCase.createdAt)}
        </time>
        <ArrowUpRight className="row-arrow" size={18} />
      </div>
    </Link>
  );
}

export function EmptyDocket({
  mine = false,
  action,
}: {
  mine?: boolean;
  action?: React.ReactNode;
}) {
  return (
    <div className="empty-state">
      <div className="empty-icon">
        <FileCode2 size={25} />
      </div>
      <h2>{mine ? "Your casebook is spotless" : "The benches are quiet"}</h2>
      <p>
        {mine
          ? "No filings yet. Either everything is fair, or you have been remarkably patient."
          : "The first public ruling will appear here once someone brings the court a real dispute."}
      </p>
      {action}
    </div>
  );
}

export function LoadingRows() {
  return (
    <div className="loading-rows" aria-label="Loading cases">
      {[0, 1, 2].map((item) => (
        <div className="loading-row" key={item}>
          <span />
          <span />
          <span />
        </div>
      ))}
    </div>
  );
}

export function PaginationControls({
  page,
  hasNext,
  onPrevious,
  onNext,
  disabled = false,
}: {
  page: number;
  hasNext: boolean;
  onPrevious: () => void;
  onNext: () => void;
  disabled?: boolean;
}) {
  return (
    <div className="pagination-controls" aria-label="Pagination">
      <button
        className="button button-light"
        type="button"
        onClick={onPrevious}
        disabled={disabled || page === 0}
        title="Previous page"
        aria-label="Previous page"
      >
        <ChevronLeft size={17} />
        Previous
      </button>
      <span>Page {page + 1}</span>
      <button
        className="button button-light"
        type="button"
        onClick={onNext}
        disabled={disabled || !hasNext}
        title="Next page"
        aria-label="Next page"
      >
        Next
        <ChevronRight size={17} />
      </button>
    </div>
  );
}
