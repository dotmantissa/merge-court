import { NextResponse } from "next/server";

import { syncCourtCase } from "@/lib/cases";

function publicCase<T extends { userId?: string }>(courtCase: T): Omit<T, "userId"> {
  return Object.fromEntries(
    Object.entries(courtCase).filter(([key]) => key !== "userId"),
  ) as Omit<T, "userId">;
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const courtCase = await syncCourtCase(id);
  if (!courtCase) {
    return NextResponse.json({ error: "Case not found" }, { status: 404 });
  }
  return NextResponse.json({ case: publicCase(courtCase) });
}
