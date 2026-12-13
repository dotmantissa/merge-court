import { NextResponse } from "next/server";

import {
  enqueueJob,
  markDelivery,
  recordDelivery,
  recordDeliveryAndEnqueueJob,
  upsertInstallation,
} from "@/lib/github-app-db";
import { verifyGitHubSignature } from "@/lib/github-app";
import {
  installationRepositories,
  installationSuspendedAt,
  planPullRequestJob,
  type InstallationWebhookPayload,
  type PullRequestWebhookPayload,
} from "@/lib/github-webhook";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const rawBody = await request.text();
  if (rawBody.length === 0 || rawBody.length > 2_000_000) {
    return NextResponse.json({ error: "Invalid webhook body" }, { status: 400 });
  }
  const signature = request.headers.get("x-hub-signature-256");
  if (!(await verifyGitHubSignature(rawBody, signature))) {
    return NextResponse.json({ error: "Invalid webhook signature" }, { status: 401 });
  }
  const event = request.headers.get("x-github-event")?.trim() ?? "";
  const deliveryId = request.headers.get("x-github-delivery")?.trim() ?? "";
  if (!event || !deliveryId) {
    return NextResponse.json(
      { error: "Missing GitHub webhook headers" },
      { status: 400 },
    );
  }
  let payload: unknown;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: "Invalid webhook JSON" }, { status: 400 });
  }

  try {
    if (event === "pull_request") {
      return await handlePullRequest(
        deliveryId,
        payload as PullRequestWebhookPayload,
      );
    }
    if (event === "installation" || event === "installation_repositories") {
      return await handleInstallation(
        event,
        deliveryId,
        payload as InstallationWebhookPayload,
      );
    }
    return NextResponse.json({ ignored: "unsupported event" }, { status: 202 });
  } catch (error) {
    console.error("GitHub webhook handling failed", error);
    return NextResponse.json({ error: "Webhook processing failed" }, { status: 500 });
  }
}

async function handlePullRequest(
  deliveryId: string,
  payload: PullRequestWebhookPayload,
) {
  const result = planPullRequestJob(payload);
  if ("ignored" in result) {
    return NextResponse.json({ ignored: result.ignored }, { status: 202 });
  }
  const plan = result.plan;
  await upsertInstallation({
    installationId: plan.installationId,
    accountId: plan.owner.id,
    accountLogin: plan.owner.login,
    accountType: plan.owner.type,
    repositorySelection: "selected",
  });
  const queued = await recordDeliveryAndEnqueueJob({
    deliveryId,
    event: "pull_request",
    action: plan.action,
    installationId: plan.installationId,
    repoId: plan.repoId,
    repo: plan.repo,
    prNumber: plan.prNumber,
    prUrl: plan.prUrl,
    headSha: plan.headSha,
    actorLogin: plan.actorLogin,
    kind: plan.kind,
    payload: plan.payload,
  });
  return NextResponse.json(
    queued.duplicate
      ? { duplicate: true }
      : { queued: true, jobId: queued.jobId },
    { status: 202 },
  );
}

async function handleInstallation(
  event: "installation" | "installation_repositories",
  deliveryId: string,
  payload: InstallationWebhookPayload,
) {
  const installation = payload.installation;
  if (!installation?.id || !installation.account?.id) {
    return NextResponse.json({ ignored: "installation is missing" }, { status: 202 });
  }
  const fresh = await recordDelivery({
    deliveryId,
    event,
    action: payload.action,
    installationId: installation.id,
  });
  if (!fresh) return NextResponse.json({ duplicate: true }, { status: 202 });

  await upsertInstallation({
    installationId: installation.id,
    accountId: installation.account.id,
    accountLogin: installation.account.login.toLowerCase(),
    accountType: installation.account.type,
    repositorySelection: installation.repository_selection || "selected",
    suspendedAt: installationSuspendedAt(payload.action),
  });

  let queued = 0;
  if (payload.action !== "deleted") {
    for (const repo of installationRepositories(event, payload)) {
      if (repo.private) continue;
      await enqueueJob({
        kind: "installation_scan",
        installationId: installation.id,
        repoId: repo.id,
        repo: repo.full_name.toLowerCase(),
        prNumber: 0,
        prUrl: "",
        headSha: "",
        action: "installation_scan",
        payload: { repository: repo.full_name.toLowerCase() },
      });
      queued += 1;
    }
  }
  await markDelivery(deliveryId, "completed");
  return NextResponse.json({ queued }, { status: 202 });
}
