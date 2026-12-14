"use client";

import { useLoginWithOAuth } from "@privy-io/react-auth";
import { Github, LogIn, X } from "lucide-react";
import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";

import { useClientAuth } from "@/lib/client-auth";

type AuthDialogValue = {
  openSignIn: () => void;
};

const AuthDialogContext = createContext<AuthDialogValue | null>(null);

function messageFrom(error: unknown) {
  const message = error instanceof Error ? error.message : "";
  if (/login with github not allowed/i.test(message)) {
    return "GitHub sign-in is not enabled for this app yet.";
  }
  return message || "That did not work. Give it another go.";
}

export function AuthDialogProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const { configured, canSignIn, stalled } = useClientAuth();
  const { initOAuth, loading } = useLoginWithOAuth({
    onComplete: () => setOpen(false),
    onError: (loginError) => setError(messageFrom(loginError)),
  });

  useEffect(() => {
    if (!open) {
      const timer = window.setTimeout(() => {
        setError("");
      }, 180);
      return () => window.clearTimeout(timer);
    }
  }, [open]);

  const value = useMemo(() => ({ openSignIn: () => setOpen(true) }), []);

  return (
    <AuthDialogContext.Provider value={value}>
      {children}
      <div className={`dialog-layer ${open ? "is-open" : ""}`} aria-hidden={!open}>
        <button
          className="dialog-scrim"
          type="button"
          aria-label="Close sign in"
          onClick={() => setOpen(false)}
        />
        <section
          className="sign-in-dialog"
          role="dialog"
          aria-modal="true"
          aria-labelledby="sign-in-title"
        >
          <button
            className="icon-button dialog-close"
            type="button"
            aria-label="Close sign in"
            title="Close"
            onClick={() => setOpen(false)}
          >
            <X size={19} />
          </button>

          <div className="dialog-icon">
            <Github size={24} />
          </div>
          <p className="eyebrow">Your place at the bench</p>
          <h2 id="sign-in-title">Sign in with GitHub</h2>
          <p className="dialog-copy">
            Use your GitHub account to file cases, track appeals, and keep your
            public contributor profile attached to your casebook.
          </p>
          {canSignIn ? (
            <>
              <button
                className="button button-primary button-wide"
                type="button"
                disabled={loading}
                onClick={() => {
                  setError("");
                  void initOAuth({ provider: "github" }).catch((loginError) => {
                    setError(messageFrom(loginError));
                  });
                }}
              >
                <LogIn size={18} />
                {loading ? "Connecting to GitHub" : "Continue with GitHub"}
              </button>
              {error ? <p className="form-error">{error}</p> : null}
            </>
          ) : (
            <p className="form-error" role="status">
              {stalled
                ? "GitHub sign-in is taking longer than expected. Refresh the page to try again."
                : configured
                  ? "GitHub sign-in is still starting. Try again in a moment."
                  : "Sign-in is not configured on this deployment yet. GitHub App setup is still available from Connect GitHub."}
              {stalled || configured ? null : (
                <>
                  {" "}
                  <a href="/connect">Connect GitHub</a>.
                </>
              )}
            </p>
          )}
        </section>
      </div>
    </AuthDialogContext.Provider>
  );
}

export function useSignInDialog() {
  const context = useContext(AuthDialogContext);
  if (!context) {
    throw new Error("useSignInDialog must be used inside AuthDialogProvider");
  }
  return context;
}
