import { NextResponse } from "next/server";

import { authError, requireUser } from "@/lib/auth";

export async function GET(request: Request) {
  try {
    const user = await requireUser(request);
    return NextResponse.json({ user });
  } catch (error) {
    const response = authError(error);
    if (response) return response;
    return NextResponse.json(
      { error: "Authentication could not be completed" },
      { status: 500 },
    );
  }
}

