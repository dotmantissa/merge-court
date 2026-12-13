import { randomBytes } from "node:crypto";

import { NextResponse } from "next/server";

import { getGitHubAppConnectionStatus } from "@/lib/github-app-config";
import {
  buildGitHubAppManifest,
  githubAppCreateUrl,
  normalizeAppBaseUrl,
  type GitHubOwnerType,
} from "@/lib/github-app-setup";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SETUP_COOKIE = "merge_court_app_setup";

function publicBaseUrl(request: Request): string {
  return normalizeAppBaseUrl(
    process.env.PUBLIC_APP_URL?.trim() || new URL(request.url).origin,
  );
}

export async function POST(request: Request) {
  let input: { ownerType?: unknown; organization?: unknown };
  try {
    input = (await request.json()) as typeof input;
  } catch {
    return NextResponse.json({ error: "Invalid setup request" }, { status: 400 });
  }
  const ownerType: GitHubOwnerType =
    input.ownerType === "organization" ? "organization" : "personal";
  const organization =
    typeof input.organization === "string" ? input.organization : "";

  let action: string;
  try {
    action = githubAppCreateUrl(ownerType, organization);
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Invalid organization" },
      { status: 400 },
    );
  }

  try {
    const baseUrl = publicBaseUrl(request);
    const status = await getGitHubAppConnectionStatus(baseUrl);
    if (status.configured) {
      return NextResponse.json(
        { error: "Merge Court's GitHub App is already configured" },
        { status: 409 },
      );
    }
    if (!status.databaseReady) {
      return NextResponse.json(
        { error: "The GitHub App setup database is not available yet" },
        { status: 503 },
      );
    }

    const state = randomBytes(24).toString("base64url");
    const response = NextResponse.json({
      action,
      manifest: buildGitHubAppManifest(baseUrl),
      state,
    });
    response.cookies.set(SETUP_COOKIE, state, {
      httpOnly: true,
      sameSite: "lax",
      secure: baseUrl.startsWith("https://"),
      path: "/",
      maxAge: 10 * 60,
    });
    return response;
  } catch (error) {
    console.error("GitHub App setup could not start", error);
    return NextResponse.json(
      { error: "GitHub App setup could not start" },
      { status: 500 },
    );
  }
}
