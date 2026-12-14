"use client";

import { usePrivy } from "@privy-io/react-auth";
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  Building2,
  Check,
  CheckCircle2,
  Github,
  GitPullRequest,
  LoaderCircle,
  LockKeyhole,
  RefreshCw,
  ShieldCheck,
  UserRound,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import { useSignInDialog } from "@/components/sign-in-dialog";

type ConnectionStatus = {
  configured: boolean;
  databaseReady: boolean;
  appSlug: string | null;
  ownerLogin: string | null;
  installUrl: string | null;
  webhookUrl: string;
  setupAvailable: boolean;
};

type SetupResponse = {
  action: string;
  manifest: Record<string, unknown>;
  state: string;
};

type OwnerType = "personal" | "organization";

const setupErrors: Record<string, string> = {
  invalid_setup_state:
    "The setup session expired or did not match. Start the App creation again.",
  app_creation_failed:
    "GitHub did not finish creating the App. Start the setup again from this page.",
  invalid_app_credentials:
    "GitHub returned an incomplete App configuration. Start the setup again.",
  credential_storage_failed:
    "Merge Court could not securely store the App credentials. Check the deployment database and retry.",
};

function errorMessage(value: string): string {
  return setupErrors[value] ?? "GitHub App setup did not complete. Try again.";
}

export default function ConnectPage() {
  const { ready, authenticated, user } = usePrivy();
  const { openSignIn } = useSignInDialog();
  const [status, setStatus] = useState<ConnectionStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [ownerType, setOwnerType] = useState<OwnerType>("personal");
  const [organization, setOrganization] = useState("");
  const [starting, setStarting] = useState(false);
  const [setupError, setSetupError] = useState("");
  const [installed, setInstalled] = useState(false);
  const [returnedError, setReturnedError] = useState("");

  const loadStatus = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/github/connect", { cache: "no-store" });
      const payload = (await response.json().catch(() => ({}))) as
        | ConnectionStatus
        | { error?: string };
      if (!response.ok) {
        throw new Error(
          "error" in payload && payload.error
            ? payload.error
            : "GitHub connection status is unavailable",
        );
      }
      setStatus(payload as ConnectionStatus);
      setLoadError("");
    } catch (error) {
      setLoadError(
        error instanceof Error
          ? error.message
          : "GitHub connection status is unavailable",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const params = new URLSearchParams(window.location.search);
      setInstalled(params.get("installed") === "1");
      setReturnedError(params.get("error") ?? "");
      void loadStatus();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadStatus]);

  async function createApp() {
    setStarting(true);
    setSetupError("");
    try {
      const response = await fetch("/api/github/app/start", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ownerType, organization }),
      });
      const payload = (await response.json().catch(() => ({}))) as
        | SetupResponse
        | { error?: string };
      if (!response.ok || !("manifest" in payload)) {
        throw new Error(
          "error" in payload && payload.error
            ? payload.error
            : "GitHub App setup could not start",
        );
      }

      const form = document.createElement("form");
      form.method = "POST";
      form.action = payload.action;
      const manifest = document.createElement("input");
      manifest.type = "hidden";
      manifest.name = "manifest";
      manifest.value = JSON.stringify(payload.manifest);
      const state = document.createElement("input");
      state.type = "hidden";
      state.name = "state";
      state.value = payload.state;
      form.append(manifest, state);
      document.body.append(form);
      form.submit();
    } catch (error) {
      setSetupError(
        error instanceof Error ? error.message : "GitHub App setup could not start",
      );
      setStarting(false);
    }
  }

  const githubLogin = user?.github?.username ?? "";
  const appReady = Boolean(status?.configured && status.installUrl);
  const databaseUnavailable = Boolean(status && !status.databaseReady);
  const statusUnavailable = !status || Boolean(loadError);

  return (
    <div className="page-wrap connect-page page-enter">
      <section className="connect-hero">
        <div className="connect-hero-copy">
          <h1>Put Merge Court on your pull requests.</h1>
          <p>
            Connect GitHub, install Merge Court on the repositories you choose,
            and make the issue-resolution check part of your merge rules.
          </p>
          <div className="connect-hero-actions">
            {ready && authenticated ? (
              <span className="connect-identity">
                <span className="connect-identity-icon">
                  <Github size={17} />
                </span>
                <span>
                  Signed in{githubLogin ? ` as ${githubLogin}` : ""}
                </span>
              </span>
            ) : ready ? (
              <button
                className="button button-dark"
                type="button"
                onClick={openSignIn}
              >
                <Github size={18} />
                Connect GitHub
              </button>
            ) : (
              <span className="connect-identity">
                <span className="connect-identity-icon">
                  <Github size={17} />
                </span>
                <span>GitHub signs you in during App creation</span>
              </span>
            )}
            {appReady ? (
              <a className="button button-primary" href={status?.installUrl ?? ""}>
                Choose repositories
                <ArrowUpRight size={17} />
              </a>
            ) : (
              <a className="button button-outline" href="#app-setup">
                Set up the App
                <ArrowRight size={17} />
              </a>
            )}
          </div>
        </div>

        <aside className="connect-status" aria-live="polite">
          <div className="connect-status-heading">
            <span
              className={`connect-status-dot ${
                appReady ? "is-ready" : loading ? "is-loading" : "is-waiting"
              }`}
            />
            <strong>
              {loading
                ? "Checking GitHub connection"
                : appReady
                  ? "Merge Court is ready to install"
                  : databaseUnavailable
                    ? "Connection service unavailable"
                    : "One-time App setup is required"}
            </strong>
          </div>
          <p>
            {appReady
              ? "GitHub will show your account and organizations, then let you choose all repositories or only the ones you trust."
              : databaseUnavailable
                ? "The deployment database is not connected yet. The instructions are available, but App creation cannot finish."
                : "Create the public Merge Court App from your GitHub account. There is no App ID, private key, or webhook secret to copy."}
          </p>
          {appReady && status?.ownerLogin ? (
            <div className="connect-status-meta">
              <span>App owner</span>
              <strong>{status.ownerLogin}</strong>
            </div>
          ) : null}
          {loadError ? (
            <button
              className="button button-quiet connect-retry"
              type="button"
              onClick={() => void loadStatus()}
            >
              <RefreshCw size={15} />
              Retry check
            </button>
          ) : null}
        </aside>
      </section>

      {installed ? (
        <div className="connect-banner is-success">
          <CheckCircle2 size={19} />
          <p>
            GitHub returned you to Merge Court. New pull requests on the selected
            repositories will start the review workflow.
          </p>
        </div>
      ) : null}
      {returnedError ? (
        <div className="connect-banner is-error">
          <AlertTriangle size={19} />
          <p>{errorMessage(returnedError)}</p>
        </div>
      ) : null}

      <section className="connect-flow-grid">
        <div className="connect-flow">
          <h2>From account to required check</h2>
          <ol className="connect-steps">
            <li>
              <span className="connect-step-number">1</span>
              <div>
                <h3>Connect your GitHub identity</h3>
                <p>
                  Sign in to confirm which maintainer account is setting up the
                  integration. This identity is separate from the App
                  installation permissions.
                </p>
              </div>
            </li>
            <li>
              <span className="connect-step-number">2</span>
              <div>
                <h3>Install the App and choose repositories</h3>
                <p>
                  On GitHub, select your personal account or an organization,
                  then choose <strong>All repositories</strong> or{" "}
                  <strong>Only select repositories</strong>. Merge Court only
                  reviews public repositories.
                </p>
              </div>
            </li>
            <li>
              <span className="connect-step-number">3</span>
              <div>
                <h3>Require the check before merge</h3>
                <p>
                  In repository rules, require{" "}
                  <strong>Merge Court: Issue Resolution</strong>. A new commit
                  creates a new review for that exact head.
                </p>
              </div>
            </li>
          </ol>
          {appReady ? (
            <a className="connect-inline-link" href={status?.installUrl ?? ""}>
              Open GitHub repository installer
              <ArrowUpRight size={16} />
            </a>
          ) : null}
        </div>

        <aside className="connect-permissions">
          <div className="connect-permissions-title">
            <ShieldCheck size={19} />
            <h2>What GitHub grants</h2>
          </div>
          <dl>
            <div>
              <dt>Checks</dt>
              <dd>Write the required review result.</dd>
            </div>
            <div>
              <dt>Pull requests</dt>
              <dd>Read the PR and its linked issues.</dd>
            </div>
            <div>
              <dt>Issues</dt>
              <dd>Maintain one sticky review comment.</dd>
            </div>
            <div>
              <dt>Contents</dt>
              <dd>Read changed files and commits.</dd>
            </div>
            <div>
              <dt>Metadata</dt>
              <dd>Identify the repository and installation.</dd>
            </div>
          </dl>
          <p className="connect-permission-note">
            You can remove repository access from GitHub at any time. Merge Court
            never receives your GitHub password.
          </p>
        </aside>
      </section>

      <section className="connect-setup" id="app-setup">
        <div className="connect-setup-copy">
          <h2>
            {appReady ? "The App is registered" : "Register the App without copying secrets"}
          </h2>
          {appReady ? (
            <p>
              The public App is ready. Use the repository installer above to grant
              it access to the account or organization you choose.
            </p>
          ) : databaseUnavailable ? (
            <p>
              App creation needs the deployment database so the generated private
              key and webhook secret can be encrypted and used by webhooks. No
              credential needs to be sent to you or pasted into this page.
            </p>
          ) : (
            <p>
              GitHub creates the App under the account you choose and returns its
              credentials directly to Merge Court. They are encrypted on the
              server and never shown in the browser.
            </p>
          )}
        </div>

        {appReady ? (
          <div className="connect-ready-action">
            <span>
              <Check size={18} />
              GitHub App registered
            </span>
            <a className="button button-primary" href={status?.installUrl ?? ""}>
              Install on GitHub
              <ArrowUpRight size={17} />
            </a>
          </div>
        ) : databaseUnavailable || statusUnavailable ? (
          <div className="connect-unavailable">
            {loading ? (
              <LoaderCircle className="spin" size={20} />
            ) : (
              <LockKeyhole size={20} />
            )}
            <div>
              <strong>
                {loading
                  ? "Checking the deployment"
                  : "Setup is unavailable right now"}
              </strong>
              <p>
                {loading
                  ? "Merge Court is checking whether the GitHub App and deployment database are ready."
                  : "The one-click App registration will return as soon as the deployment service is reachable."}
              </p>
            </div>
            <button
              className="button button-outline"
              type="button"
              onClick={() => void loadStatus()}
            >
              <RefreshCw size={16} />
              Check again
            </button>
          </div>
        ) : (
          <div className="connect-owner-form">
            <div className="connect-owner-toggle" role="group" aria-label="App owner">
              <button
                type="button"
                className={ownerType === "personal" ? "is-active" : ""}
                aria-pressed={ownerType === "personal"}
                onClick={() => setOwnerType("personal")}
              >
                <UserRound size={16} />
                My account
              </button>
              <button
                type="button"
                className={ownerType === "organization" ? "is-active" : ""}
                aria-pressed={ownerType === "organization"}
                onClick={() => setOwnerType("organization")}
              >
                <Building2 size={16} />
                An organization
              </button>
            </div>
            {ownerType === "organization" ? (
              <label className="connect-org-field">
                <span>Organization login</span>
                <input
                  type="text"
                  value={organization}
                  placeholder="your-org"
                  autoComplete="organization"
                  onChange={(event) => setOrganization(event.target.value)}
                />
              </label>
            ) : null}
            <button
              className="button button-primary"
              type="button"
              onClick={() => void createApp()}
              disabled={starting || (ownerType === "organization" && !organization.trim())}
            >
              {starting ? (
                <LoaderCircle className="spin" size={17} />
              ) : (
                <GitPullRequest size={17} />
              )}
              {starting ? "Opening GitHub" : "Create the App on GitHub"}
            </button>
            <p className="connect-form-note">
              GitHub will sign you in and ask you to confirm the App permissions
              before it is created. No Merge Court sign-in is required.
            </p>
            {setupError ? <p className="form-error">{setupError}</p> : null}
          </div>
        )}
      </section>

      <p className="connect-footnote">
        Looking for the public record instead?{" "}
        <Link href="/reviews">Browse GitHub review rulings</Link>.
      </p>
    </div>
  );
}
