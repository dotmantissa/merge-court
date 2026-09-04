"use client";

import { usePrivy } from "@privy-io/react-auth";
import {
  ArrowLeft,
  Check,
  CircleAlert,
  Clock3,
  Copy,
  ExternalLink,
  FileCode2,
  Gavel,
  Github,
  GitPullRequest,
  LoaderCircle,
  RefreshCw,
  RotateCcw,
  Scale,
  ShieldCheck,
  X,
} from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  type FormEvent,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";

import {
  formatAmount,
  formatDate,
  StatusBadge,
  verdictLabel,
} from "@/components/court-ui";
import { useSignInDialog } from "@/components/sign-in-dialog";
import { useCourtApi } from "@/lib/client-api";
import { scoreCaseQuality, scoreLabel } from "@/lib/scoring";
import type { CourtCase } from "@/lib/types";

const scoreLabels: Array<{
  key: keyof CourtCase["scores"];
  label: string;
  detail: string;
}> = [
  { key: "issueFit", label: "Issue fit", detail: "Does the work solve the ask?" },
  {
    key: "codeQuality",
    label: "Code quality",
    detail: "Is the change sound and maintainable?",
  },
  { key: "tests", label: "Tests", detail: "Is there proof it keeps working?" },
  {
    key: "originality",
    label: "Originality",
    detail: "Is this genuinely their contribution?",
  },
  {
    key: "engagement",
    label: "Engagement",
    detail: "Did the contributor do the work in good faith?",
  },
];

function shortHash(value: string | null) {
  if (!value) return "Pending";
  return value.length > 18 ? `${value.slice(0, 10)}...${value.slice(-6)}` : value;
}

function studioTransactionUrl(value: string | null) {
  return value ? `https://explorer-studio.genlayer.com/tx/${value}` : null;
}

function evidenceFacts(courtCase: CourtCase) {
  const evidence = courtCase.evidence;
  const facts: Array<{ label: string; value: string }> = [];
  for (const [key, value] of Object.entries(evidence)) {
    if (facts.length >= 8) break;
    if (typeof value === "string" || typeof value === "number") {
      facts.push({
        label: key.replaceAll("_", " "),
        value: String(value),
      });
    } else if (typeof value === "boolean") {
      facts.push({ label: key.replaceAll("_", " "), value: value ? "Yes" : "No" });
    } else if (Array.isArray(value)) {
      facts.push({
        label: key.replaceAll("_", " "),
        value: `${value.length} records`,
      });
    }
  }
  if (facts.length === 0 && courtCase.preview) {
    return [
      {
        label: "changed files",
        value: String(courtCase.preview.pull.changedFiles),
      },
      {
        label: "additions",
        value: String(courtCase.preview.pull.additions),
      },
      {
        label: "deletions",
        value: String(courtCase.preview.pull.deletions),
      },
      { label: "CI checks", value: courtCase.preview.checks.state },
    ];
  }
  return facts;
}

export default function CasePage() {
  const params = useParams<{ id: string }>();
  const api = useCourtApi();
  const { ready, authenticated } = usePrivy();
  const { openSignIn } = useSignInDialog();
  const [courtCase, setCourtCase] = useState<CourtCase | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [appealOpen, setAppealOpen] = useState(false);
  const [appealReason, setAppealReason] = useState("");
  const [appealing, setAppealing] = useState(false);
  const [appealError, setAppealError] = useState("");
  const [retrying, setRetrying] = useState(false);
  const [retryError, setRetryError] = useState("");
  const [copied, setCopied] = useState("");

  const load = useCallback(async () => {
    try {
      const result = await api<{ case: CourtCase }>(`/api/cases/${params.id}`);
      setCourtCase(result.case);
      setError("");
      return result.case;
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "This case could not be loaded",
      );
      return null;
    } finally {
      setLoading(false);
    }
  }, [api, params.id]);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  useEffect(() => {
    if (
      !courtCase ||
      !["submitting", "filing", "filed", "dispatching", "retrying", "reviewing", "appealed"].includes(
        courtCase.status,
      )
    ) {
      return;
    }
    const timer = window.setInterval(() => void load(), 8_000);
    return () => window.clearInterval(timer);
  }, [courtCase, load]);

  const facts = useMemo(
    () => (courtCase ? evidenceFacts(courtCase) : []),
    [courtCase],
  );
  const overallScore = useMemo(
    () =>
      courtCase
        ? scoreCaseQuality(courtCase.scores, courtCase.preview)
        : null,
    [courtCase],
  );

  function beginAppeal() {
    if (!ready || !authenticated) {
      openSignIn();
      return;
    }
    setAppealOpen(true);
  }

  async function retryReview() {
    if (!ready || !authenticated) {
      openSignIn();
      return;
    }
    if (!courtCase) return;
    setRetrying(true);
    setRetryError("");
    try {
      const result = await api<{ case: CourtCase }>(
        `/api/cases/${courtCase.id}/retry`,
        { method: "POST" },
        true,
      );
      setCourtCase(result.case);
    } catch (requestError) {
      setRetryError(
        requestError instanceof Error
          ? requestError.message
          : "The review could not restart",
      );
    } finally {
      setRetrying(false);
    }
  }

  async function submitAppeal(event: FormEvent) {
    event.preventDefault();
    if (!courtCase) return;
    setAppealing(true);
    setAppealError("");
    try {
      await api(
        `/api/cases/${courtCase.id}/appeal`,
        {
          method: "POST",
          body: JSON.stringify({ reason: appealReason }),
        },
        true,
      );
      setAppealOpen(false);
      setAppealReason("");
      await load();
    } catch (requestError) {
      setAppealError(
        requestError instanceof Error ? requestError.message : "Appeal failed",
      );
    } finally {
      setAppealing(false);
    }
  }

  async function copyValue(label: string, value: string | null) {
    if (!value) return;
    await navigator.clipboard.writeText(value);
    setCopied(label);
    window.setTimeout(() => setCopied(""), 1500);
  }

  if (loading) {
    return (
      <div className="page-wrap case-loading">
        <LoaderCircle className="spin" size={24} />
        <p>Calling the case to order</p>
      </div>
    );
  }

  if (!courtCase || error) {
    return (
      <div className="page-wrap centered-page">
        <div className="signed-out-state">
          <span className="large-icon">
            <CircleAlert size={30} />
          </span>
          <h1>Case not found</h1>
          <p>{error || "That record is not on the docket."}</p>
          <Link className="button button-dark" href="/">
            <ArrowLeft size={18} />
            Return to the docket
          </Link>
        </div>
      </div>
    );
  }

  const isWorking = ["submitting", "filing", "filed", "dispatching", "retrying", "reviewing"].includes(
    courtCase.status,
  );
  const canAppeal = courtCase.status === "ruled" && Boolean(courtCase.verdict);
  const appealFailed = courtCase.appealStatus === "failed";

  return (
    <div className="page-wrap case-page page-enter">
      <Link className="back-link" href="/">
        <ArrowLeft size={16} />
        Public docket
      </Link>

      <section className="case-heading">
        <div>
          <div className="case-kicker">
            <Github size={15} />
            {courtCase.repo}
            {courtCase.chainCaseId ? (
              <span>Case {courtCase.chainCaseId}</span>
            ) : null}
          </div>
          <h1>
            {courtCase.preview?.pull.title || "Pull request under review"}
          </h1>
          <p>
            {courtCase.preview
              ? `PR ${courtCase.preview.pull.number} by ${courtCase.preview.pull.author}`
              : "GitHub evidence attached"}
          </p>
        </div>
        <StatusBadge
          status={courtCase.status}
          verdict={courtCase.verdict}
        />
      </section>

      {courtCase.error ? (
        <div className="notice notice-error case-notice review-failure">
          <CircleAlert size={20} />
          <div>
            {courtCase.status === "failed" ? (
              <strong>The review stopped before a ruling</strong>
            ) : null}
            <span>{courtCase.error}</span>
            {retryError ? <small>{retryError}</small> : null}
          </div>
          {courtCase.status === "failed" ? (
            <button
              className="button button-dark"
              type="button"
              onClick={() => void retryReview()}
              disabled={retrying}
            >
              {retrying ? <LoaderCircle className="spin" size={17} /> : <RotateCcw size={17} />}
              {retrying ? "Restarting review" : "Try the review again"}
            </button>
          ) : null}
        </div>
      ) : null}

      {isWorking ? (
        <section className="review-progress">
          <div className="review-orbit">
            <Scale size={27} />
            <span />
          </div>
          <div>
            <p className="eyebrow">Validators at work</p>
            <h2>The evidence is being read</h2>
            <p>
              GitHub records are live, so this can take a little while. You can
              leave this page. The ruling will still land here.
            </p>
          </div>
          <button
            className="icon-button"
            type="button"
            aria-label="Refresh case"
            title="Refresh case"
            onClick={() => void load()}
          >
            <RefreshCw size={18} />
          </button>
        </section>
      ) : null}

      {courtCase.verdict ? (
        <section className={`ruling-banner ruling-${courtCase.verdict.toLowerCase()}`}>
          <div className="ruling-seal">
            {courtCase.verdict === "FULL" ? (
              <Check size={30} />
            ) : courtCase.verdict === "DUPLICATE" ? (
              <Copy size={28} />
            ) : (
              <Gavel size={28} />
            )}
          </div>
          <div className="ruling-copy">
            <p className="eyebrow">The ruling</p>
            <h2>{verdictLabel(courtCase.verdict)}</h2>
            <p>
              {courtCase.summary ||
                "The validators reached consensus on the submitted work."}
            </p>
          </div>
          <div className="ruling-payout">
            <strong>{courtCase.payoutBps / 100}%</strong>
            <span>recommended payout</span>
            <small>{courtCase.confidence}% confidence</small>
          </div>
        </section>
      ) : null}

      <div className="case-content-grid">
        <div className="case-primary">
          <section className="case-section">
            <div className="section-heading">
              <div>
                <p className="eyebrow">Reasoned scores</p>
                <h2>How the work held up</h2>
              </div>
              <ShieldCheck size={21} />
            </div>
            <div className="case-overall-score" aria-label="Overall case score">
              <div>
                <span>Overall case score</span>
                <small>
                  {overallScore === null
                    ? "Available after the validators issue a ruling"
                    : `${scoreLabel(overallScore)} · weighted from the ruling scores`}
                </small>
              </div>
              <strong>{overallScore === null ? "—" : overallScore}</strong>
              <span>/100</span>
            </div>
            <div className="score-list">
              {scoreLabels.map((score) => {
                const value = Math.max(0, Math.min(100, courtCase.scores[score.key]));
                return (
                  <div className="score-row" key={score.key}>
                    <div>
                      <span>{score.label}</span>
                      <small>{score.detail}</small>
                    </div>
                    <div className="score-track">
                      <span style={{ width: `${value}%` }} />
                    </div>
                    <strong>{value}</strong>
                  </div>
                );
              })}
            </div>
          </section>

          <section className="case-section">
            <div className="section-heading">
              <div>
                <p className="eyebrow">Findings</p>
                <h2>What moved the ruling</h2>
              </div>
              <FileCode2 size={21} />
            </div>
            {courtCase.findings.length ? (
              <ol className="findings-list">
                {courtCase.findings.map((finding, index) => (
                  <li key={`${finding}-${index}`}>
                    <span>{index + 1}</span>
                    <p>{finding}</p>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="muted-copy">
                Findings will appear once the validators finish their review.
              </p>
            )}
          </section>

          <section className="case-section">
            <div className="section-heading">
              <div>
                <p className="eyebrow">Evidence record</p>
                <h2>Facts pulled from the source</h2>
              </div>
              <Github size={21} />
            </div>
            <div className="evidence-facts">
              {facts.map((fact) => (
                <div key={fact.label}>
                  <span>{fact.label}</span>
                  <strong>{fact.value}</strong>
                </div>
              ))}
            </div>
            <div className="source-links">
              <a href={courtCase.issueUrl} target="_blank" rel="noreferrer">
                <CircleAlert size={16} />
                GitHub issue
                <ExternalLink size={14} />
              </a>
              <a href={courtCase.prUrl} target="_blank" rel="noreferrer">
                <GitPullRequest size={16} />
                Pull request
                <ExternalLink size={14} />
              </a>
            </div>
          </section>
        </div>

        <aside className="case-sidebar">
          <section className="case-section case-summary">
            <p className="eyebrow">Case details</p>
            <dl>
              <div>
                <dt>Bounty tier</dt>
                <dd>{courtCase.bountyTier.toLowerCase()}</dd>
              </div>
              <div>
                <dt>Bounty amount</dt>
                <dd>{formatAmount(courtCase.bountyAmount)}</dd>
              </div>
              <div>
                <dt>Filed</dt>
                <dd>{formatDate(courtCase.createdAt)}</dd>
              </div>
              <div>
                <dt>Contributor</dt>
                <dd>{courtCase.contributor || courtCase.preview?.pull.author || "Pending"}</dd>
              </div>
              {courtCase.reasonCode ? (
                <div>
                  <dt>Reason code</dt>
                  <dd>{courtCase.reasonCode.replaceAll("_", " ").toLowerCase()}</dd>
                </div>
              ) : null}
              {courtCase.duplicateOf ? (
                <div>
                  <dt>Duplicate of</dt>
                  <dd>{courtCase.duplicateOf}</dd>
                </div>
              ) : null}
            </dl>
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
              <span>Filing</span>
              {studioTransactionUrl(courtCase.filingTx) ? (
                <a
                  className="transaction-link"
                  href={studioTransactionUrl(courtCase.filingTx) ?? undefined}
                  target="_blank"
                  rel="noreferrer"
                  title="Open filing transaction in the Studionet explorer"
                >
                  <code>{shortHash(courtCase.filingTx)}</code>
                  <ExternalLink size={13} />
                </a>
              ) : (
                <code>{shortHash(courtCase.filingTx)}</code>
              )}
              <button
                type="button"
                aria-label="Copy filing transaction"
                title="Copy filing transaction"
                onClick={() => void copyValue("filing", courtCase.filingTx)}
              >
                {copied === "filing" ? <Check size={15} /> : <Copy size={15} />}
              </button>
            </div>
            <div className="transaction-row">
              <span>Review</span>
              {studioTransactionUrl(courtCase.adjudicationTx) ? (
                <a
                  className="transaction-link"
                  href={studioTransactionUrl(courtCase.adjudicationTx) ?? undefined}
                  target="_blank"
                  rel="noreferrer"
                  title="Open review transaction in the Studionet explorer"
                >
                  <code>{shortHash(courtCase.adjudicationTx)}</code>
                  <ExternalLink size={13} />
                </a>
              ) : (
                <code>{shortHash(courtCase.adjudicationTx)}</code>
              )}
              <button
                type="button"
                aria-label="Copy review transaction"
                title="Copy review transaction"
                onClick={() => void copyValue("review", courtCase.adjudicationTx)}
              >
                {copied === "review" ? <Check size={15} /> : <Copy size={15} />}
              </button>
            </div>
            <p>
              The database keeps this page quick. The contract remains the
              authority.
            </p>
          </section>

          {canAppeal || courtCase.status === "appealed" ? (
            <section className="appeal-box">
              <Clock3 size={20} />
              <div>
                <h2>
                  {courtCase.status === "appealed"
                    ? "Appeal submitted"
                    : appealFailed
                      ? "Appeal did not change the ruling"
                    : "Disagree with the ruling?"}
                </h2>
                <p>
                  {courtCase.status === "appealed"
                    ? "A larger validator group is taking another look."
                    : appealFailed
                      ? courtCase.appealError ||
                        "The original ruling is back on the docket. You can submit another appeal while the appeal window remains open."
                      : "Point to the evidence that was missed. A bond applies and is handled for you."}
                </p>
              </div>
              {canAppeal ? (
                <button className="button button-outline" onClick={beginAppeal}>
                  <Gavel size={17} />
                  Appeal ruling
                </button>
              ) : null}
            </section>
          ) : null}
        </aside>
      </div>

      <div
        className={`dialog-layer ${appealOpen ? "is-open" : ""}`}
        aria-hidden={!appealOpen}
      >
        <button
          className="dialog-scrim"
          type="button"
          aria-label="Close appeal"
          onClick={() => setAppealOpen(false)}
        />
        <section
          className="sign-in-dialog appeal-dialog"
          role="dialog"
          aria-modal="true"
          aria-labelledby="appeal-title"
        >
          <button
            className="icon-button dialog-close"
            type="button"
            aria-label="Close appeal"
            title="Close"
            onClick={() => setAppealOpen(false)}
          >
            <X size={19} />
          </button>
          <div className="dialog-icon">
            <Gavel size={24} />
          </div>
          <p className="eyebrow">Optimistic Democracy</p>
          <h2 id="appeal-title">Ask for another look</h2>
          <p className="dialog-copy">
            Your note is stored with the appeal record. GenLayer reruns the
            original ruling against its submitted GitHub evidence; this note is
            not validator input.
          </p>
          <form className="dialog-form" onSubmit={submitAppeal}>
            <label htmlFor="appeal-reason">Appeal record note</label>
            <textarea
              id="appeal-reason"
              rows={6}
              minLength={20}
              maxLength={1200}
              placeholder="Record the evidence you believe was misunderstood."
              value={appealReason}
              onChange={(event) => setAppealReason(event.target.value)}
              required
              autoFocus
            />
            <div className="character-count">{appealReason.length} of 1200</div>
            {appealError ? <p className="form-error">{appealError}</p> : null}
            <button className="button button-primary button-wide" disabled={appealing}>
              {appealing ? <LoaderCircle className="spin" size={18} /> : <Gavel size={18} />}
              {appealing ? "Submitting appeal" : "Submit appeal"}
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}
