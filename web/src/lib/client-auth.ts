"use client";

import { usePrivy } from "@privy-io/react-auth";
import { useEffect, useState } from "react";

import { hasConfiguredPrivyAppId } from "@/lib/auth-config";

const AUTH_READY_TIMEOUT_MS = 8_000;

export function useClientAuth() {
  const {
    ready: privyReady,
    authenticated: privyAuthenticated,
    user,
  } = usePrivy();
  const configured = hasConfiguredPrivyAppId();
  const [timedOut, setTimedOut] = useState(false);

  useEffect(() => {
    if (privyReady || !configured) {
      return;
    }
    const timer = window.setTimeout(
      () => setTimedOut(true),
      AUTH_READY_TIMEOUT_MS,
    );
    return () => window.clearTimeout(timer);
  }, [configured, privyReady]);

  const stalled = configured && !privyReady && timedOut;
  const pending = configured && !privyReady && !timedOut;

  return {
    configured,
    ready: !pending,
    canSignIn: privyReady && configured,
    stalled,
    authenticated: privyReady && privyAuthenticated,
    user: privyReady ? user : null,
  };
}
