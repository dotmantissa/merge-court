import { NextResponse } from "next/server";

import { getContributor } from "@/lib/db";

function publicCase<T extends { userId?: string }>(courtCase: T): Omit<T, "userId"> {
  return Object.fromEntries(
    Object.entries(courtCase).filter(([key]) => key !== "userId"),
  ) as Omit<T, "userId">;
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ login: string }> },
) {
  const { login } = await context.params;
  const result = await getContributor(login);
  if (!result) {
    return NextResponse.json(
      { error: "That contributor has not joined Merge Court" },
      { status: 404 },
    );
  }
  return NextResponse.json({
    contributor: result.contributor,
    cases: result.cases.map(publicCase),
  });
}
