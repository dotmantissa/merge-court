import { NextResponse } from "next/server";

import { listCaseLeaderboard } from "@/lib/db";

function publicCase<T extends { userId?: string }>(courtCase: T): Omit<T, "userId"> {
  return Object.fromEntries(
    Object.entries(courtCase).filter(([key]) => key !== "userId"),
  ) as Omit<T, "userId">;
}

function numberParam(value: string | null) {
  const parsed = Number(value ?? 0);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : 0;
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const result = await listCaseLeaderboard({
    search: url.searchParams.get("search") ?? "",
    limit: 10,
    offset: numberParam(url.searchParams.get("offset")),
  });
  return NextResponse.json({
    cases: result.cases.map(publicCase),
    hasMore: result.hasMore,
  });
}
