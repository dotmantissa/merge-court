import { NextResponse } from "next/server";

import { listContributors } from "@/lib/db";

function numberParam(value: string | null) {
  const parsed = Number(value ?? 0);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : 0;
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const result = await listContributors({
    search: url.searchParams.get("search") ?? "",
    limit: 10,
    offset: numberParam(url.searchParams.get("offset")),
  });
  return NextResponse.json(result);
}
