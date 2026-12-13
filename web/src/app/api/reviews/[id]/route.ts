import { NextResponse } from "next/server";

import { getReviewById } from "@/lib/github-app-db";
import { publicReview } from "@/lib/public-review";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const review = await getReviewById(id);
    if (!review) {
      return NextResponse.json({ error: "Review not found" }, { status: 404 });
    }
    return NextResponse.json({ review: publicReview(review) });
  } catch (error) {
    console.error("Public review lookup failed", error);
    return NextResponse.json(
      { error: "Review could not be loaded" },
      { status: 500 },
    );
  }
}
