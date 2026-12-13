import "server-only";

import { existsSync } from "node:fs";
import { createServer } from "node:http";

import { db, ensureDb } from "@/lib/db-core";
import {
  claimNextJob,
  completeJob,
  failJob,
  markDelivery,
  retryJob,
} from "@/lib/github-app-db";
import { retryDelaySeconds } from "@/lib/review-workflow";
import {
  finalizeFailedJob,
  jobMayRetry,
  processReviewJob,
} from "@/lib/review-worker";

loadEnvironment();

const pollMilliseconds = numberEnv("WORKER_POLL_MS", 3_000);
const healthPort = numberEnv("WORKER_HEALTH_PORT", 3001);
const runOnce = process.env.WORKER_ONCE === "1";

let shuttingDown = false;
let lastLoopAt = new Date().toISOString();
let lastError: string | null = null;
let processed = 0;

const health = createServer(async (request, response) => {
  if (request.url !== "/healthz" && request.url !== "/readyz") {
    response.writeHead(404, { "content-type": "application/json" });
    response.end(JSON.stringify({ error: "not_found" }));
    return;
  }
  if (request.url === "/readyz") {
    try {
      await ensureDb();
      await db().query("SELECT 1");
    } catch (error) {
      lastError = errorText(error);
      response.writeHead(503, { "content-type": "application/json" });
      response.end(
        JSON.stringify({
          status: "unavailable",
          lastLoopAt,
          processed,
          lastError,
        }),
      );
      return;
    }
  }
  response.writeHead(200, { "content-type": "application/json" });
  response.end(
    JSON.stringify({
      status: shuttingDown ? "draining" : "ok",
      lastLoopAt,
      processed,
      lastError,
    }),
  );
});

if (healthPort > 0) {
  health.listen(healthPort, "0.0.0.0", () => {
    console.log(`Merge Court worker health listening on :${healthPort}`);
  });
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

main().catch(async (error) => {
  console.error("Merge Court worker stopped unexpectedly", error);
  await cleanup();
  process.exitCode = 1;
});

async function main() {
  console.log("Merge Court worker started");
  while (!shuttingDown) {
    lastLoopAt = new Date().toISOString();
    let job;
    try {
      job = await claimNextJob(300);
    } catch (error) {
      lastError = errorText(error);
      console.error("Could not claim a review job", error);
      if (runOnce) break;
      await sleep(pollMilliseconds);
      continue;
    }
    if (!job) {
      if (runOnce) break;
      await sleep(pollMilliseconds);
      continue;
    }

    try {
      await processReviewJob(job);
      await completeJob(job.id);
      if (job.deliveryId) await markDelivery(job.deliveryId, "completed");
      processed += 1;
      lastError = null;
      console.log(`Completed ${job.kind} job ${job.id}`);
    } catch (error) {
      lastError = errorText(error);
      console.error(`Review job ${job.id} failed`, error);
      if (jobMayRetry(job, error)) {
        const delay = retryDelaySeconds(job.attempts);
        await retryJob(job.id, lastError, delay);
        if (job.deliveryId) await markDelivery(job.deliveryId, "retrying", lastError);
        console.log(
          `Scheduled ${job.kind} job ${job.id} for retry in ${delay}s`,
        );
      } else {
        await failJob(job.id, lastError);
        if (job.deliveryId) await markDelivery(job.deliveryId, "failed", lastError);
        await finalizeFailedJob(job, error).catch((publishError) => {
          console.error("Could not record terminal review failure", publishError);
        });
      }
    }
    if (runOnce) break;
  }
  await cleanup();
}

function shutdown(signal: string) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`Merge Court worker received ${signal}; draining current job`);
}

async function cleanup() {
  await new Promise<void>((resolve) => {
    if (!health.listening) {
      resolve();
      return;
    }
    health.close(() => resolve());
  });
  try {
    await db().end();
  } catch {
    // The database may never have been initialized if startup failed early.
  }
}

function loadEnvironment() {
  for (const file of [".env.local", ".env"]) {
    if (!existsSync(file)) continue;
    try {
      process.loadEnvFile(file);
    } catch (error) {
      console.warn(`Could not load ${file}`, error);
    }
  }
}

function numberEnv(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const value = Number(raw);
  return Number.isFinite(value) && value >= 0 ? value : fallback;
}

function errorText(error: unknown): string {
  return (error instanceof Error ? error.message : String(error)).slice(0, 2000);
}

function sleep(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}
