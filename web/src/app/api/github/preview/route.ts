import { NextResponse } from "next/server";

import {
  fetchGitHubPreview,
  GitHubInputError,
} from "@/lib/github";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const issue = url.searchParams.get("issue") ?? "";
  const pull = url.searchParams.get("pr") ?? "";
  try {
    const preview = await fetchGitHubPreview(issue, pull);
    return NextResponse.json({ preview });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "GitHub preview failed";
    return NextResponse.json(
      { error: message },
      { status: error instanceof GitHubInputError ? 400 : 502 },
    );
  }
}

