"use client";

import { LogOut, X } from "lucide-react";
import { useEffect, useRef } from "react";

export function SignOutDialog({
  open,
  accountName,
  busy,
  error,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  accountName?: string;
  busy: boolean;
  error: string;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const cancelButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const focusTimer = window.setTimeout(() => cancelButton.current?.focus(), 0);
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !busy) onCancel();
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener("keydown", closeOnEscape);
    };
  }, [busy, onCancel, open]);

  return (
    <div className={`dialog-layer ${open ? "is-open" : ""}`} aria-hidden={!open}>
      <button
        className="dialog-scrim"
        type="button"
        aria-label="Close sign out confirmation"
        onClick={onCancel}
        disabled={busy}
      />
      <section
        className="sign-in-dialog sign-out-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="sign-out-title"
      >
        <button
          className="icon-button dialog-close"
          type="button"
          aria-label="Close sign out confirmation"
          title="Close"
          onClick={onCancel}
          disabled={busy}
        >
          <X size={19} />
        </button>
        <div className="dialog-icon">
          <LogOut size={24} />
        </div>
        <p className="eyebrow">Before you leave the bench</p>
        <h2 id="sign-out-title">Sign out of Merge Court?</h2>
        <p className="dialog-copy">
          {accountName ? `You are signed in as ${accountName}. ` : ""}
          Your cases will stay put.
        </p>
        {error ? <p className="form-error">{error}</p> : null}
        <div className="dialog-actions">
          <button
            ref={cancelButton}
            className="button button-outline"
            type="button"
            onClick={onCancel}
            disabled={busy}
          >
            Stay signed in
          </button>
          <button
            className="button button-dark"
            type="button"
            onClick={onConfirm}
            disabled={busy}
          >
            <LogOut size={17} />
            {busy ? "Signing out" : "Sign out"}
          </button>
        </div>
      </section>
    </div>
  );
}
