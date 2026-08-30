"use client";

import { useLoginWithEmail } from "@privy-io/react-auth";
import { ArrowLeft, Check, LogIn, Mail, X } from "lucide-react";
import {
  createContext,
  type FormEvent,
  type ReactNode,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";

type AuthDialogValue = {
  openSignIn: () => void;
};

const AuthDialogContext = createContext<AuthDialogValue | null>(null);

function messageFrom(error: unknown) {
  return error instanceof Error
    ? error.message
    : "That did not work. Give it another go.";
}

export function AuthDialogProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [step, setStep] = useState<"email" | "code">("email");
  const [error, setError] = useState("");
  const { sendCode, loginWithCode, state } = useLoginWithEmail({
    onComplete: () => setOpen(false),
    onError: (loginError) => setError(messageFrom(loginError)),
  });

  useEffect(() => {
    if (!open) {
      const timer = window.setTimeout(() => {
        setCode("");
        setError("");
        setStep("email");
      }, 180);
      return () => window.clearTimeout(timer);
    }
  }, [open]);

  const value = useMemo(() => ({ openSignIn: () => setOpen(true) }), []);
  const busy =
    state.status === "sending-code" || state.status === "submitting-code";

  async function submitEmail(event: FormEvent) {
    event.preventDefault();
    setError("");
    try {
      await sendCode({ email: email.trim() });
      setStep("code");
    } catch (sendError) {
      setError(messageFrom(sendError));
    }
  }

  async function submitCode(event: FormEvent) {
    event.preventDefault();
    setError("");
    try {
      await loginWithCode({ code: code.trim() });
    } catch (loginError) {
      setError(messageFrom(loginError));
    }
  }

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
            {step === "email" ? <Mail size={24} /> : <Check size={24} />}
          </div>
          <p className="eyebrow">Your place at the bench</p>
          <h2 id="sign-in-title">
            {step === "email" ? "Sign in with email" : "Check your inbox"}
          </h2>
          <p className="dialog-copy">
            {step === "email"
              ? "No wallet popups. No seed phrase ceremony. Just your email."
              : `We sent a six digit code to ${email}. It should arrive before the suspense gets silly.`}
          </p>

          {step === "email" ? (
            <form onSubmit={submitEmail} className="dialog-form">
              <label htmlFor="sign-in-email">Email address</label>
              <div className="input-with-icon">
                <Mail size={18} />
                <input
                  id="sign-in-email"
                  type="email"
                  autoComplete="email"
                  placeholder="you@example.com"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  required
                  autoFocus={open}
                />
              </div>
              <button className="button button-primary button-wide" disabled={busy}>
                <LogIn size={18} />
                {busy ? "Sending code" : "Send sign in code"}
              </button>
            </form>
          ) : (
            <form onSubmit={submitCode} className="dialog-form">
              <label htmlFor="sign-in-code">Six digit code</label>
              <input
                className="code-input"
                id="sign-in-code"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9]{6}"
                maxLength={6}
                placeholder="000000"
                value={code}
                onChange={(event) =>
                  setCode(event.target.value.replace(/\D/g, "").slice(0, 6))
                }
                required
                autoFocus
              />
              <button className="button button-primary button-wide" disabled={busy}>
                <Check size={18} />
                {busy ? "Checking code" : "Enter the court"}
              </button>
              <button
                className="button button-quiet button-wide"
                type="button"
                onClick={() => {
                  setStep("email");
                  setCode("");
                  setError("");
                }}
              >
                <ArrowLeft size={17} />
                Use another email
              </button>
            </form>
          )}
          {error ? <p className="form-error">{error}</p> : null}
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
