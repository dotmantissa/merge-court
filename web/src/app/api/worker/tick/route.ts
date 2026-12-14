import { NextResponse } from "next/server";

import { claimNextJob } from "@/lib/github-app-db";
import { runClaimedJob, type ClaimedJobResult } from "@/lib/review-worker";
import type { ReviewJob } from "@/lib/types";
import {
  WORKER_TRIGGER_KINDS,
  workerTriggerAuthorized,
  type WorkerTriggerKind,
} from "@/lib/worker-trigger";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

async function tick(request: Request) {
  const secret =
    process.env.WORKER_TRIGGER_SECRET?.trim() ||
    process.env.CRON_SECRET?.trim();
  if (!secret) {
    return NextResponse.json(
      { error: "Worker trigger is not configured" },
      { status: 503 },
    );
  }
  if (
    !workerTriggerAuthorized(request.headers.get("authorization"), secret)
  ) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const requested = new URL(request.url).searchParams.get("kind")?.trim() ?? "";
  if (
    requested &&
    !WORKER_TRIGGER_KINDS.includes(requested as WorkerTriggerKind)
  ) {
    return NextResponse.json({ error: "Invalid job kind" }, { status: 400 });
  }
  const kind = requested ? (requested as WorkerTriggerKind) : undefined;

  let job: ReviewJob | null;
  try {
    job = await claimNextJob(300, kind);
  } catch (error) {
    console.error("Could not claim a worker job", error);
    return NextResponse.json(
      { error: "Worker queue is unavailable" },
      { status: 503 },
    );
  }
  if (!job) return NextResponse.json({ idle: true });

  let result: ClaimedJobResult;
  try {
    result = await runClaimedJob(job);
  } catch (error) {
    console.error(`Worker job ${job.id} could not be finalized`, error);
    return NextResponse.json(
      { error: "Worker job could not be finalized", jobId: job.id },
      { status: 500 },
    );
  }
  return NextResponse.json({
    job: {
      id: job.id,
      kind: job.kind,
      repo: job.repo,
      prNumber: job.prNumber,
      headSha: job.headSha,
    },
    result,
  });
}

export const GET = tick;
export const POST = tick;
