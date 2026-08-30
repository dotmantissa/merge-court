import { NextResponse } from "next/server";

import { syncCourtCase } from "@/lib/cases";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const courtCase = await syncCourtCase(id);
  if (!courtCase) {
    return NextResponse.json({ error: "Case not found" }, { status: 404 });
  }
  return NextResponse.json({ case: courtCase });
}

