import { createAppAuth } from "@octokit/auth-app";
import { NextResponse } from "next/server";

import { loadGitHubAppConfig } from "@/lib/github-app-config";
import { workerTriggerAuthorized } from "@/lib/worker-trigger";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const GITHUB_API = "https://api.github.com";

async function authorize(request: Request) {
  const secret =
    process.env.WORKER_TRIGGER_SECRET?.trim() ||
    process.env.CRON_SECRET?.trim();
  if (!secret) {
    return NextResponse.json(
      { error: "App permission updates are not configured" },
      { status: 503 },
    );
  }
  if (!workerTriggerAuthorized(request.headers.get("authorization"), secret)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const config = await loadGitHubAppConfig();
  if (!config) {
    return NextResponse.json(
      { error: "Merge Court's GitHub App is not configured" },
      { status: 503 },
    );
  }
  const auth = createAppAuth({
    appId: config.appId,
    privateKey: config.privateKey,
  });
  const { token } = await auth({ type: "app" });
  return { token, headers: { authorization: `Bearer ${token}` } };
}

function summarizeInstallation(value: Record<string, unknown>) {
  return {
    id: value.id,
    account: (value.account as { login?: string } | undefined)?.login ?? null,
    repositorySelection: value.repository_selection ?? null,
    permissions: value.permissions ?? null,
    suspendedAt: value.suspended_at ?? null,
  };
}

export async function GET(request: Request) {
  const auth = await authorize(request);
  if (auth instanceof NextResponse) return auth;
  const response = await fetch(`${GITHUB_API}/app/installations`, {
    headers: {
      ...auth.headers,
      accept: "application/vnd.github+json",
      "x-github-api-version": "2022-11-28",
    },
  });
  const data = await response.json();
  if (!response.ok) {
    return NextResponse.json(
      { error: data.message ?? "GitHub rejected the installation request" },
      { status: 502 },
    );
  }
  return NextResponse.json({
    installations: (data as Record<string, unknown>[]).map(summarizeInstallation),
  });
}
