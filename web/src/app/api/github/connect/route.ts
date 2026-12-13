import { NextResponse } from "next/server";

import { getGitHubAppConnectionStatus } from "@/lib/github-app-config";
import { normalizeAppBaseUrl } from "@/lib/github-app-setup";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function publicBaseUrl(request: Request): string {
  return normalizeAppBaseUrl(
    process.env.PUBLIC_APP_URL?.trim() || new URL(request.url).origin,
  );
}

export async function GET(request: Request) {
  try {
    const status = await getGitHubAppConnectionStatus(publicBaseUrl(request));
    return NextResponse.json({
      ...status,
      setupAvailable: !status.configured && status.databaseReady,
    });
  } catch (error) {
    console.error("GitHub connection status failed", error);
    return NextResponse.json(
      {
        configured: false,
        databaseReady: false,
        appSlug: null,
        ownerLogin: null,
        installUrl: null,
        webhookUrl: `${publicBaseUrl(request)}/api/github/webhook`,
        setupAvailable: false,
      },
      { status: 503 },
    );
  }
}
