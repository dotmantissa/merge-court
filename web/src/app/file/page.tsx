"use client";

import { usePrivy } from "@privy-io/react-auth";
import {
  ArrowRight,
  CheckCircle2,
  CircleAlert,
  ExternalLink,
  FileCode2,
  Github,
  GitPullRequest,
  LoaderCircle,
  Scale,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { type FormEvent, useMemo, useState } from "react";

import { useSignInDialog } from "@/components/sign-in-dialog";
import { ApiError, useCourtApi } from "@/lib/client-api";
import type { BountyTier, CourtCase, GitHubPreview } from "@/lib/types";

const tiers: Array<{
  value: BountyTier;
  label: string;
  description: string;
}> = [
  { value: "TINY", label: "Tiny", description: "A focused fix" },
  { value: "STANDARD", label: "Standard", description: "Solid issue work" },
  { value: "MAJOR", label: "Major", description: "A broad change" },
  { value: "CRITICAL", label: "Critical", description: "Serious stakes" },
];

function requestMessage(error: unknown) {
  return error instanceof Error
    ? error.message
    : "The court clerk dropped the paperwork. Try once more.";
}

export default function FileCasePage() {
  const api = useCourtApi();
  const router = useRouter();
  const { ready, authenticated } = usePrivy();
  const { openSignIn } = useSignInDialog();
  const [issueUrl, setIssueUrl] = useState("");
  const [prUrl, setPrUrl] = useState("");
  const [tier, setTier] = useState<BountyTier>("STANDARD");
  const [amount, setAmount] = useState("");
  const [preview, setPreview] = useState<GitHubPreview | null>(null);
  const [previewFor, setPreviewFor] = useState("");
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [filing, setFiling] = useState(false);
  const [error, setError] = useState("");
  const [duplicateCaseId, setDuplicateCaseId] = useState<string | null>(null);

  const currentPair = useMemo(
    () => `${issueUrl.trim()}|${prUrl.trim()}`,
    [issueUrl, prUrl],
  );
  const previewCurrent = preview && previewFor === currentPair;

  async function loadPreview(event: FormEvent) {
    event.preventDefault();
    setError("");
    setDuplicateCaseId(null);
    setLoadingPreview(true);
    try {
      const query = new URLSearchParams({
        issue: issueUrl.trim(),
        pr: prUrl.trim(),
      });
      const result = await api<{ preview: GitHubPreview }>(
        `/api/github/preview?${query.toString()}`,
      );
      setPreview(result.preview);
      setPreviewFor(currentPair);
    } catch (previewError) {
      setPreview(null);
      setError(requestMessage(previewError));
    } finally {
      setLoadingPreview(false);
    }
  }

  async function fileCase() {
    if (!authenticated) {
      openSignIn();
      return;
    }
    if (!previewCurrent) {
      setError("Preview the current GitHub evidence before filing");
      return;
    }
    if (!/^[1-9][0-9]{0,29}$/.test(amount)) {
      setError("Enter a whole bounty amount greater than zero");
      return;
    }
    setError("");
    setDuplicateCaseId(null);
    setFiling(true);
    try {
      const result = await api<{ case: CourtCase }>(
        "/api/cases",
        {
          method: "POST",
          body: JSON.stringify({
            issueUrl: issueUrl.trim(),
            prUrl: prUrl.trim(),
            bountyTier: tier,
            bountyAmount: amount,
          }),
        },
        true,
      );
      router.push(`/cases/${result.case.id}`);
    } catch (filingError) {
      setError(requestMessage(filingError));
      if (filingError instanceof ApiError) {
        const existingCaseId = filingError.details.existingCaseId;
        setDuplicateCaseId(
          typeof existingCaseId === "string" ? existingCaseId : null,
        );
      }
      setFiling(false);
    }
  }

  return (
    <div className="page-wrap file-page page-enter">
      <section className="compact-heading">
        <div>
          <p className="eyebrow">New dispute</p>
          <h1>Bring a case</h1>
          <p className="page-intro">
            Give the court the issue and the work. We will fetch the facts.
          </p>
        </div>
        <div className="filing-assurance">
          <ShieldCheck size={18} />
          <span>You will never be asked to sign a transaction.</span>
        </div>
      </section>

      <div className="filing-layout">
        <section className="filing-form">
          <div className="form-section-heading">
            <span>1</span>
            <div>
              <h2>GitHub evidence</h2>
              <p>Public repositories only. The court reads live records.</p>
            </div>
          </div>

          <form className="evidence-form" onSubmit={loadPreview}>
            <label htmlFor="issue-url">Issue URL</label>
            <div className="input-with-icon">
              <Github size={18} />
              <input
                id="issue-url"
                type="url"
                placeholder="https://github.com/owner/repo/issues/42"
                value={issueUrl}
                onChange={(event) => setIssueUrl(event.target.value)}
                required
              />
            </div>

            <label htmlFor="pr-url">Pull request URL</label>
            <div className="input-with-icon">
              <GitPullRequest size={18} />
              <input
                id="pr-url"
                type="url"
                placeholder="https://github.com/owner/repo/pull/84"
                value={prUrl}
                onChange={(event) => setPrUrl(event.target.value)}
                required
              />
            </div>

            <button
              className="button button-dark"
              type="submit"
              disabled={loadingPreview}
            >
              {loadingPreview ? (
                <LoaderCircle className="spin" size={18} />
              ) : (
                <Sparkles size={18} />
              )}
              {loadingPreview ? "Reading GitHub" : "Preview evidence"}
            </button>
          </form>

          <div className="section-rule" />

          <div className="form-section-heading">
            <span>2</span>
            <div>
              <h2>Bounty terms</h2>
              <p>Tell the validators how much work this issue carries.</p>
            </div>
          </div>

          <fieldset className="tier-fieldset">
            <legend>Bounty tier</legend>
            <div className="tier-grid">
              {tiers.map((item) => (
                <button
                  type="button"
                  key={item.value}
                  className={tier === item.value ? "is-selected" : ""}
                  onClick={() => setTier(item.value)}
                >
                  <span>{item.label}</span>
                  <small>{item.description}</small>
                  {tier === item.value ? <CheckCircle2 size={17} /> : null}
                </button>
              ))}
            </div>
          </fieldset>

          <label htmlFor="bounty-amount">Bounty amount</label>
          <div className="amount-input">
            <input
              id="bounty-amount"
              type="text"
              inputMode="numeric"
              placeholder="Enter the posted amount"
              value={amount}
              onChange={(event) =>
                setAmount(event.target.value.replace(/\D/g, "").slice(0, 30))
              }
            />
            <span>whole units</span>
          </div>
          <p className="field-note">
            This records the promised bounty. Merge Court does not take custody
            of it.
          </p>

          {error ? (
            <div className="notice notice-error">
              <CircleAlert size={18} />
              <div>
                <span>{error}</span>
                {duplicateCaseId ? (
                  <Link
                    className="notice-link"
                    href={`/cases/${duplicateCaseId}`}
                  >
                    View the existing case
                    <ArrowRight size={14} />
                  </Link>
                ) : null}
              </div>
            </div>
          ) : null}

          <button
            className="button button-primary filing-submit"
            type="button"
            disabled={!ready || filing || !previewCurrent}
            onClick={fileCase}
          >
            {filing ? <LoaderCircle className="spin" size={18} /> : <Scale size={18} />}
            {filing
              ? "Opening the case"
              : authenticated
                ? "Open this case"
                : "Sign in to open this case"}
            {!filing ? <ArrowRight size={18} /> : null}
          </button>
          <p className="submit-note">
            Filing and review happen through the court relayer. The hard parts
            stay out of your way.
          </p>
        </section>

        <aside className={`evidence-preview ${previewCurrent ? "has-data" : ""}`}>
          {previewCurrent && preview ? (
            <>
              <div className="preview-topline">
                <span className="live-dot" />
                Live GitHub evidence
                <span>{preview.repo}</span>
              </div>
              <div className="preview-record">
                <span>Issue {preview.issue.number}</span>
                <h2>{preview.issue.title}</h2>
                <p>
                  Opened by {preview.issue.author} with {preview.issue.comments}{" "}
                  comments
                </p>
                <a href={preview.issue.url} target="_blank" rel="noreferrer">
                  View issue
                  <ExternalLink size={14} />
                </a>
              </div>
              <div className="preview-connector">
                <span />
                <ArrowRight size={18} />
              </div>
              <div className="preview-record">
                <span>Pull request {preview.pull.number}</span>
                <h2>{preview.pull.title}</h2>
                <p>
                  {preview.pull.author} changed {preview.pull.changedFiles} files
                  with {preview.pull.additions} additions and{" "}
                  {preview.pull.deletions} deletions
                </p>
                <a href={preview.pull.url} target="_blank" rel="noreferrer">
                  View pull request
                  <ExternalLink size={14} />
                </a>
              </div>
              <div className="preview-facts">
                <div>
                  <CheckCircle2 size={17} />
                  <span>CI checks</span>
                  <strong>{preview.checks.state}</strong>
                </div>
                <div>
                  <FileCode2 size={17} />
                  <span>Files read</span>
                  <strong>{preview.files.length}</strong>
                </div>
              </div>
              <div className="file-sample">
                <p>Changed files</p>
                {preview.files.slice(0, 5).map((file) => (
                  <div key={file.filename}>
                    <span>{file.filename}</span>
                    <small>
                      +{file.additions} {file.deletions ? `−${file.deletions}` : ""}
                    </small>
                  </div>
                ))}
                {preview.files.length > 5 ? (
                  <p className="more-files">
                    And {preview.files.length - 5} more for the validators
                  </p>
                ) : null}
              </div>
            </>
          ) : (
            <div className="preview-empty">
              <div className="preview-illustration">
                <Github size={38} />
                <span />
                <Scale size={38} />
              </div>
              <h2>Evidence will appear here</h2>
              <p>
                Add a matching issue and pull request, then let the court clerk
                fetch the current record.
              </p>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
