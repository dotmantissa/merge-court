import { NextResponse } from "next/server";

import { authError, requireUser } from "@/lib/auth";
import { retryCourtCase } from "@/lib/cases";

function publicCase<T extends { userId?: string }>(courtCase: T): Omit<T, "userId"> {
  return Object.fromEntries(
    Object.entries(courtCase).filter(([key]) => key !== "userId"),
  ) as Omit<T, "userId">;
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const user = await requireUser(request);
    const { id } = await context.params;
    const courtCase = await retryCourtCase({ user, caseId: id });
    return NextResponse.json({ case: publicCase(courtCase) });
  } catch (error) {
    const response = authError(error);
    if (response) return response;
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Review retry failed" },
      { status: 422 },
    );
  }
}
