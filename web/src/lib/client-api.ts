"use client";

import { usePrivy } from "@privy-io/react-auth";
import { useCallback } from "react";

export class ApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export function useCourtApi() {
  const { getAccessToken } = usePrivy();

  return useCallback(
    async <T>(path: string, init?: RequestInit, authenticated = false) => {
      const headers = new Headers(init?.headers);
      if (init?.body) headers.set("content-type", "application/json");
      if (authenticated) {
        const token = await getAccessToken();
        if (!token) throw new ApiError("Sign in required", 401);
        headers.set("authorization", `Bearer ${token}`);
      }
      const response = await fetch(path, {
        ...init,
        headers,
        cache: "no-store",
      });
      const payload = (await response.json().catch(() => ({}))) as {
        error?: string;
      };
      if (!response.ok) {
        throw new ApiError(payload.error ?? "The request could not be completed", response.status);
      }
      return payload as T;
    },
    [getAccessToken],
  );
}
