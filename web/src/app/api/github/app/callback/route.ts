import { timingSafeEqual } from "node:crypto";

import { NextRequest, NextResponse } from "next/server";

import { saveGitHubAppConfig } from "@/lib/github-app-config";
import {
  githubAppInstallUrl,
  normalizeAppBaseUrl,
} from "@/lib/github-app-setup";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SETUP_COOKIE = "merge_court_app_setup";

type ManifestConversion = {
  id?: number;
  slug?: string;
  pem?: string;
  webhook_secret?: string;
  owner?: {
    login?: string;
  };
};

function publicBaseUrl(request: Request): string {
  return normalizeAppBaseUrl(
    process.env.PUBLIC_APP_URL?.trim() || new URL(request.url).origin,
  );
}

function statesMatch(left: string, right: string): boolean {
  const leftBuffer = Buffer.from(left, "utf8");
  const rightBuffer = Buffer.from(right, "utf8");
  return (
    leftBuffer.length === rightBuffer.length &&
    timingSafeEqual(leftBuffer, rightBuffer)
  );
}

function failure(baseUrl: string, reason: string): NextResponse {
  const target = new URL("/connect", baseUrl);
  target.searchParams.set("error", reason);
  return NextResponse.redirect(target, 303);
}

export async function GET(request: NextRequest) {
  const baseUrl = publicBaseUrl(request);
  const url = new URL(request.url);
  const code = url.searchParams.get("code")?.trim() ?? "";
  const state = url.searchParams.get("state")?.trim() ?? "";
  const expectedState = request.cookies.get(SETUP_COOKIE)?.value ?? "";

  if (!code || !state || !expectedState || !statesMatch(state, expectedState)) {
    return failure(baseUrl, "invalid_setup_state");
  }

  let conversion: ManifestConversion;
  try {
    const response = await fetch(
      `https://api.github.com/app-manifests/${encodeURIComponent(code)}/conversions`,
      {
        method: "POST",
        headers: {
          Accept: "application/vnd.github+json",
          "X-GitHub-Api-Version": "2022-11-28",
        },
        cache: "no-store",
      },
    );
    if (!response.ok) {
      console.error("GitHub App manifest conversion failed", response.status);
      return failure(baseUrl, "app_creation_failed");
    }
    conversion = (await response.json()) as ManifestConversion;
  } catch (error) {
    console.error("GitHub App manifest conversion failed", error);
    return failure(baseUrl, "app_creation_failed");
  }

  const appId = Number(conversion.id);
  const slug = conversion.slug?.trim() ?? "";
  if (
    !Number.isSafeInteger(appId) ||
    appId <= 0 ||
    !slug ||
    !conversion.pem ||
    !conversion.webhook_secret
  ) {
    return failure(baseUrl, "invalid_app_credentials");
  }

  try {
    await saveGitHubAppConfig({
      appId,
      slug,
      ownerLogin: conversion.owner?.login?.trim() ?? "",
      privateKey: conversion.pem,
      webhookSecret: conversion.webhook_secret,
    });
  } catch (error) {
    console.error("GitHub App credentials could not be stored", error);
    return failure(baseUrl, "credential_storage_failed");
  }

  const response = NextResponse.redirect(githubAppInstallUrl(slug), 303);
  response.cookies.delete(SETUP_COOKIE);
  return response;
}
