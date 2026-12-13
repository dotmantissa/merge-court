"use client";

import {
  ArrowLeft,
  Check,
  CircleAlert,
  ExternalLink,
  Gavel,
  Github,
  GitPullRequest,
  LoaderCircle,
  RefreshCw,
  ShieldCheck,
  SkipForward,
} from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";

import { formatDate } from "@/components/court-ui";
import { ReviewStatusBadge } from "@/components/github-review-ui";
import { useCourtApi } from "@/lib/client-api";
import type { PublicGitHubReview } from "@/lib/public-review";
import type { ReviewIssueResult } from "@/lib/types";

const scoreLabels: Array<{
  key: keyof Pick<
    ReviewIssueResult,
    "issueFit" | "codeQuality" | "tests" | "originality" | "engagement"
  >;
  label: string;
}> = [
  { key: "issueFit", label: "Issue fit" },
  { key: "codeQuality", label: "Code quality" },
  { key: "tests", label: "Tests" },
  { key: "originality", label: "Originality" },
  { key: "engagement", label: "Engagement" },
];

export default function ReviewPage() {
  const params = useParams<{ id: string }>();
  const api = useCourtApi();
  const [review, setReview] = useState<PublicGitHubReview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const result = await api<{ review: PublicGitHubReview }>(
        `/api/reviews/${params.id}`,
      );
      setReview(result.review);
      setError("");
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "This review could not be loaded",
      );
    } finally {
      setLoading(false);
    }
  }, [api, params.id]);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  useEffect(() => {
    if (!review || !["queued", "running"].includes(review.status)) return;
    const timer = window.setInterval(() => void load(), 7_000);
    return () => window.clearInterval(timer);
  }, [load, review]);

  const facts = useMemo(() => (review ? evidenceFacts(review) : []), [review]);

  if (loading) {
    return (
      <div className="page-wrap case-loading">
        <LoaderCircle className="spin" size={24} />
        <p>Opening the review record</p>
      </div>
    );
  }

  if (!review || error) {
    return (
      <div className="page-wrap centered-page">
        <div className="signed-out-state">
          <span className="large-icon">
            <CircleAlert size={30} />
          </span>
          <h1>Review not found</h1>
          <p>{error || "That review is not in the public log."}</p>
          <Link className="button button-dark" href="/reviews">
            <ArrowLeft size={18} />
            Return to the review log
          </Link>
        </div>
      </div>
    );
  }

  const working = ["queued", "running"].includes(review.status);
  const passed = review.status === "passed" || review.status === "overridden";

  return (
    <div className="page-wrap case-page page-enter">
      <Link className="back-link" href="/reviews">
        <ArrowLeft size={16} />
        Review log
      </Link>

      <section className="case-heading">
        <div>
          <div className="case-kicker">
            <Github size={15} />
            {review.repo}
            <span>PR #{review.prNumber}</span>
            {review.chainReviewId ? <span>Ruling {review.chainReviewId}</span> : null}
          </div>
          <h1>Issue-resolution review for pull request #{review.prNumber}</h1>
          <p>
            {review.contributor ? `Opened by ${review.contributor} · ` : ""}
            head {review.headSha.slice(0, 10)} · {formatDate(review.createdAt)}
          </p>
        </div>
        <ReviewStatusBadge status={review.status} />
      </section>

      {review.error ? (
        <div className="notice notice-error case-notice review-failure">
          <CircleAlert size={20} />
          <div>
            <strong>The worker needs a retry</strong>
            <span>{review.error}</span>
            <small>
              A maintainer can add the <code>merge-court:retry</code> label.
            </small>
          </div>
        </div>
      ) : null}

      {working ? (
        <section className="review-progress">
          <div className="review-orbit">
            <Gavel size={27} />
            <span />
          </div>
          <div>
            <p className="eyebrow">GenLayer at work</p>
            <h2>The linked issues are being compared with the patch</h2>
            <p>
              Filing, adjudication, and validator agreement can take a few
              minutes. This page refreshes automatically.
            </p>
          </div>
          <button
            className="icon-button"
            type="button"
            aria-label="Refresh review"
            title="Refresh review"
            onClick={() => void load()}
          >
            <RefreshCw size={18} />
          </button>
        </section>
      ) : (
        <section className={`ruling-banner ${passed ? "ruling-full" : ""}`}>
          <div className="ruling-seal">
            {passed ? (
              <Check size={30} />
            ) : review.status === "skipped" ? (
              <SkipForward size={28} />
            ) : (
              <Gavel size={28} />
            )}
          </div>
          <div className="ruling-copy">
            <p className="eyebrow">The check</p>
            <h2>{resultTitle(review)}</h2>
            <p>{review.summary || "No summary was recorded for this review."}</p>
          </div>
          <div className="ruling-payout">
            <strong>{review.confidence}%</strong>
            <span>confidence</span>
            <small>{review.issues.length} issue result{review.issues.length === 1 ? "" : "s"}</small>
          </div>
        </section>
      )}

      {review.overrideActor ? (
        <div className="notice review-override-notice">
          <ShieldCheck size={19} />
          <span>
            Maintainer override recorded by <strong>@{review.overrideActor}</strong>
            {review.overrideAt ? ` on ${formatDate(review.overrideAt)}` : ""}.
          </span>
        </div>
      ) : null}

      <div className="case-content-grid">
        <div className="case-primary">
          {review.issues.length === 0 ? (
            <section className="case-section">
              <div className="section-heading">
                <div>
                  <p className="eyebrow">Issue results</p>
                  <h2>No issue verdicts</h2>
                </div>
                <ShieldCheck size={21} />
              </div>
              <p className="muted-copy">{review.summary}</p>
            </section>
          ) : (
            review.issues.map((issue) => (
              <section className="case-section" key={issue.issueUrl}>
                <div className="section-heading">
                  <div>
                    <p className="eyebrow">Linked issue</p>
                    <h2>
                      <a href={issue.issueUrl} target="_blank" rel="noreferrer">
                        #{issue.number} · {verdictLabel(issue.verdict)}
                      </a>
                    </h2>
                  </div>
                  <span className="review-confidence">{issue.confidence}% confidence</span>
                </div>
                <p className="muted-copy review-issue-summary">{issue.summary}</p>
                <div className="score-list">
                  {scoreLabels.map((score) => {
                    const value = Math.max(0, Math.min(100, issue[score.key]));
                    return (
                      <div className="score-row" key={score.key}>
                        <div>
                          <span>{score.label}</span>
                        </div>
                        <div className="score-track">
                          <span style={{ width: `${value}%` }} />
                        </div>
                        <strong>{value}</strong>
                      </div>
                    );
                  })}
                </div>
                {issue.findings.length > 0 ? (
                  <ul className="findings-list review-findings">
                    {issue.findings.map((finding, index) => (
                      <li key={`${issue.number}-${index}`}>
                        <span>{index + 1}</span>
                        <p>{finding}</p>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </section>
            ))
          )}

          {review.findings.length > 0 ? (
            <section className="case-section">
              <div className="section-heading">
                <div>
                  <p className="eyebrow">Overall reasoning</p>
                  <h2>What the court found</h2>
                </div>
                <Gavel size={21} />
              </div>
              <ul className="findings-list">
                {review.findings.map((finding, index) => (
                  <li key={index}>
                    <span>{index + 1}</span>
                    <p>{finding}</p>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </div>

        <aside className="case-sidebar">
          <section className="case-section">
            <div className="section-heading">
              <div>
                <p className="eyebrow">GitHub record</p>
                <h2>Evidence</h2>
              </div>
              <GitPullRequest size={21} />
            </div>
            <div className="source-links review-source-links">
              <a href={review.prUrl} target="_blank" rel="noreferrer">
                <GitPullRequest size={14} />
                Pull request
              </a>
              {review.issueUrls.map((issueUrl) => (
                <a key={issueUrl} href={issueUrl} target="_blank" rel="noreferrer">
                  <ExternalLink size={14} />
                  Issue #{issueNumber(issueUrl)}
                </a>
              ))}
            </div>
            {facts.length > 0 ? (
              <div className="evidence-facts review-evidence-facts">
                {facts.map((fact) => (
                  <div key={fact.label}>
                    <span>{fact.label}</span>
                    <strong>{fact.value}</strong>
                  </div>
                ))}
              </div>
            ) : null}
            {review.evidenceDigest ? (
              <p className="review-digest">
                Evidence digest <code>{review.evidenceDigest}</code>
              </p>
            ) : null}
          </section>

          <section className="case-section chain-record">
            <div className="section-heading">
              <div>
                <p className="eyebrow">On-chain record</p>
                <h2>GenLayer Studio</h2>
              </div>
              <span className="live-dot" />
            </div>
            <div className="transaction-row">
              <span>Review</span>
              <TransactionLink value={review.filingTx} />
            </div>
            <div className="transaction-row">
              <span>Ruling</span>
              <TransactionLink value={review.adjudicationTx} />
            </div>
            <p>
              The contract is authoritative. This log is the fast public index.
            </p>
          </section>
        </aside>
      </div>
    </div>
  );
}

function TransactionLink({ value }: { value: string | null }) {
  if (!value) return <code>Pending</code>;
  const short = value.length > 18 ? `${value.slice(0, 10)}...${value.slice(-6)}` : value;
  return (
    <a
      className="transaction-link"
      href={`https://explorer-studio.genlayer.com/tx/${value}`}
      target="_blank"
      rel="noreferrer"
    >
      <code>{short}</code>
      <ExternalLink size={13} />
    </a>
  );
}

function resultTitle(review: PublicGitHubReview): string {
  if (review.status === "overridden") return "Maintainer override applied";
  if (review.status === "skipped") return "Review skipped";
  if (review.status === "superseded") return "A newer state replaced this review";
  if (review.status === "failed") return "Does not resolve every linked issue";
  if (review.status === "passed") return "Resolves every linked issue";
  return "Review needs attention";
}

function verdictLabel(verdict: ReviewIssueResult["verdict"]): string {
  if (verdict === "FULL") return "Resolved";
  if (verdict === "PARTIAL") return "Partial";
  if (verdict === "DUPLICATE") return "Duplicate";
  return "Not resolved";
}

function evidenceFacts(review: PublicGitHubReview): Array<{ label: string; value: string }> {
  const stable =
    review.evidence.stable && typeof review.evidence.stable === "object"
      ? (review.evidence.stable as Record<string, unknown>)
      : {};
  const facts: Array<{ label: string; value: string }> = [];
  for (const [key, value] of Object.entries(stable)) {
    if (facts.length >= 6) break;
    if (typeof value === "string" || typeof value === "number") {
      facts.push({ label: key.replaceAll("_", " "), value: String(value) });
    } else if (typeof value === "boolean") {
      facts.push({ label: key.replaceAll("_", " "), value: value ? "Yes" : "No" });
    } else if (Array.isArray(value)) {
      facts.push({ label: key.replaceAll("_", " "), value: `${value.length} records` });
    }
  }
  return facts;
}

function issueNumber(url: string): string {
  return url.match(/\/issues\/([0-9]+)$/)?.[1] ?? "?";
}
