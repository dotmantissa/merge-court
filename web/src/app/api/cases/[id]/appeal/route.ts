import { NextResponse } from "next/server";
import { z } from "zod";

import { authError, requireUser } from "@/lib/auth";
import { appealCourtCase } from "@/lib/cases";

const appealSchema = z.object({
  reason: z.string().trim().min(20).max(1200),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const user = await requireUser(request);
    const parsed = appealSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Explain the disputed evidence in at least 20 characters" },
        { status: 400 },
      );
    }
    const { id } = await context.params;
    const appeal = await appealCourtCase({
      user,
      caseId: id,
      reason: parsed.data.reason,
    });
    return NextResponse.json({ appeal }, { status: 201 });
  } catch (error) {
    const response = authError(error);
    if (response) return response;
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Appeal failed" },
      { status: 422 },
    );
  }
}

