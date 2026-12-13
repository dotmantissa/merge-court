import { NextResponse } from "next/server";

import { listReviews } from "@/lib/github-app-db";
import { publicReview } from "@/lib/public-review";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const url = new URL(request.url);
  try {
    const result = await listReviews({
      limit: parseInteger(url.searchParams.get("limit"), 20),
      offset: parseInteger(url.searchParams.get("offset"), 0),
      search: url.searchParams.get("search") ?? "",
    });
    return NextResponse.json({
      reviews: result.reviews.map(publicReview),
      hasMore: result.hasMore,
    });
  } catch (error) {
    console.error("Public review list failed", error);
    return NextResponse.json(
      { error: "Reviews could not be loaded" },
      { status: 500 },
    );
  }
}

function parseInteger(value: string | null, fallback: number): number {
  if (!value) return fallback;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) ? parsed : fallback;
}
