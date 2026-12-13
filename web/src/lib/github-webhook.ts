import {
  GITHUB_OVERRIDE_LABEL,
  GITHUB_RETRY_LABEL,
} from "@/lib/env";
import type { ReviewJobKind } from "@/lib/types";

type RepositoryPayload = {
  id: number;
  full_name: string;
  private: boolean;
  owner?: {
    id?: number;
    login?: string;
    type?: string;
  };
};

export type PullRequestWebhookPayload = {
  action: string;
  installation?: { id: number };
  repository: RepositoryPayload;
  pull_request: {
    number: number;
    html_url: string;
    draft: boolean;
    state: string;
    head: { sha: string };
    base: { repo: RepositoryPayload };
  };
  label?: { name?: string };
  sender?: { login?: string; id?: number };
};

export type InstallationWebhookPayload = {
  action: string;
  installation: {
    id: number;
    account: {
      id: number;
      login: string;
      type: string;
    };
    repository_selection: string;
  };
  repositories?: RepositoryPayload[];
  repositories_added?: RepositoryPayload[];
  repositories_removed?: RepositoryPayload[];
  sender?: { login?: string; id?: number };
};

export type PullRequestJobPlan = {
  installationId: number;
  repoId: number;
  repo: string;
  prNumber: number;
  prUrl: string;
  headSha: string;
  action: string;
  actorLogin: string | null;
  kind: ReviewJobKind;
  owner: {
    id: number;
    login: string;
    type: string;
  };
  payload: Record<string, unknown>;
};

export function planPullRequestJob(
  payload: PullRequestWebhookPayload,
): { ignored: string } | { plan: PullRequestJobPlan } {
  if (!payload.installation?.id) return { ignored: "missing installation" };
  if (payload.repository.private || payload.pull_request.base.repo.private) {
    return { ignored: "private repositories are not supported" };
  }
  const action = payload.action;
  const label = payload.label?.name ?? "";
  const reviewActions = new Set([
    "opened",
    "reopened",
    "ready_for_review",
    "synchronize",
    "edited",
  ]);
  let kind: ReviewJobKind | null = null;
  if (reviewActions.has(action)) {
    if (payload.pull_request.draft) return { ignored: "draft pull request" };
    kind = "review";
  } else if (action === "labeled" && label === GITHUB_OVERRIDE_LABEL) {
    kind = "override";
  } else if (action === "unlabeled" && label === GITHUB_OVERRIDE_LABEL) {
    kind = "override";
  } else if (action === "labeled" && label === GITHUB_RETRY_LABEL) {
    kind = "retry";
  } else {
    return { ignored: "event action is not reviewed" };
  }
  if (!/^[a-f0-9]{40}$/i.test(payload.pull_request.head.sha)) {
    return { ignored: "pull request head is invalid" };
  }
  const owner = payload.repository.owner;
  if (!owner?.id || !owner.login || !owner.type) {
    return { ignored: "repository owner is missing" };
  }
  return {
    plan: {
      installationId: payload.installation.id,
      repoId: payload.repository.id,
      repo: payload.repository.full_name.toLowerCase(),
      prNumber: payload.pull_request.number,
      prUrl: payload.pull_request.html_url,
      headSha: payload.pull_request.head.sha.toLowerCase(),
      action,
      actorLogin: payload.sender?.login?.toLowerCase() ?? null,
      kind,
      owner: {
        id: owner.id,
        login: owner.login.toLowerCase(),
        type: owner.type,
      },
      payload: {
        label,
        actorId: payload.sender?.id ?? null,
        draft: payload.pull_request.draft,
        state: payload.pull_request.state,
      },
    },
  };
}

export function installationRepositories(
  event: "installation" | "installation_repositories",
  payload: InstallationWebhookPayload,
): RepositoryPayload[] {
  if (event === "installation_repositories") {
    return payload.repositories_added ?? [];
  }
  return (payload.repositories ?? []).filter((repo) => repo.private === false);
}

export function installationSuspendedAt(
  action: string,
): Date | null {
  if (action === "suspend" || action === "deleted") return new Date();
  if (action === "unsuspend" || action === "created") return null;
  return null;
}
