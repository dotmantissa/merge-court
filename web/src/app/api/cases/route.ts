import { NextResponse } from "next/server";
import { z } from "zod";

import { authError, requireUser } from "@/lib/auth";
import {
  createCourtCase,
  DuplicateCaseError,
  listCases,
} from "@/lib/cases";
import {
  fetchGitHubPreview,
  GitHubInputError,
  normalizeGitHubPair,
} from "@/lib/github";

const caseSchema = z.object({
  issueUrl: z.string().max(400),
  prUrl: z.string().max(400),
  bountyTier: z.enum(["TINY", "STANDARD", "MAJOR", "CRITICAL"]),
  bountyAmount: z.string().regex(/^[1-9][0-9]{0,29}$/),
});

function publicCase<T extends { userId?: string }>(courtCase: T): Omit<T, "userId"> {
  return Object.fromEntries(
    Object.entries(courtCase).filter(([key]) => key !== "userId"),
  ) as Omit<T, "userId">;
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const mine = url.searchParams.get("mine") === "1";
  try {
    const user = mine ? await requireUser(request) : null;
    const cases = await listCases({ userId: user?.id, limit: 60 });
    return NextResponse.json({ cases: cases.map(publicCase) });
  } catch (error) {
    const response = authError(error);
    if (response) return response;
    return NextResponse.json(
      { error: "Cases could not be loaded" },
      { status: 500 },
    );
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireUser(request);
    const parsed = caseSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Check the issue, pull request, tier, and bounty amount" },
        { status: 400 },
      );
    }
    const pair = normalizeGitHubPair(parsed.data.issueUrl, parsed.data.prUrl);
    const preview = await fetchGitHubPreview(pair.issueUrl, pair.prUrl);
    const courtCase = await createCourtCase({
      user,
      ...pair,
      bountyTier: parsed.data.bountyTier,
      bountyAmount: BigInt(parsed.data.bountyAmount),
      preview,
    });
    return NextResponse.json({ case: publicCase(courtCase) }, { status: 201 });
  } catch (error) {
    const response = authError(error);
    if (response) return response;
    const message = error instanceof Error ? error.message : "Case filing failed";
    if (error instanceof DuplicateCaseError) {
      return NextResponse.json(
        {
          error: message,
          existingCaseId: error.case.id,
          existingCase: {
            issueUrl: error.case.issueUrl,
            prUrl: error.case.prUrl,
          },
        },
        { status: 409 },
      );
    }
    const status = error instanceof GitHubInputError ? 400 : 422;
    return NextResponse.json({ error: message }, { status });
  }
}
