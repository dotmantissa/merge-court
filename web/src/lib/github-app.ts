import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";

import { createAppAuth } from "@octokit/auth-app";
import { Octokit } from "@octokit/rest";

import {
  GITHUB_CHECK_NAME,
  GITHUB_MAX_LINKED_ISSUES,
  githubAppId,
  githubPrivateKey,
  githubWebhookSecret,
} from "@/lib/env";
import type { CheckConclusion } from "@/lib/types";

const clients = new Map<number, Octokit>();

export const STICKY_COMMENT_MARKER = "<!-- merge-court-review -->";

export type GitHubIssueReference = {
  number: number;
  url: string;
  state: "open" | "closed";
  title: string;
  repository: string;
};

export type PullRequestRecord = {
  number: number;
  url: string;
  headSha: string;
  title: string;
  body: string;
  draft: boolean;
  state: string;
  merged: boolean;
  contributor: string;
  repoId: number;
  repo: string;
  private: boolean;
};

export type CheckRunInput = {
  name?: string;
  status: "queued" | "in_progress" | "completed";
  conclusion?: CheckConclusion | null;
  title: string;
  summary: string;
  text?: string;
  detailsUrl?: string;
};

export type CheckRunResult = {
  id: number;
  htmlUrl: string;
};

type GraphqlIssueReference = {
  number: number;
  url: string;
  state: string;
  title: string;
  repository: { nameWithOwner: string };
};

type GraphqlLinkedIssues = {
  repository: {
    pullRequest: {
      closingIssuesReferences: {
        nodes: GraphqlIssueReference[];
      };
    } | null;
  } | null;
};

export function installationClient(installationId: number): Octokit {
  const cached = clients.get(installationId);
  if (cached) return cached;
  const client = new Octokit({
    authStrategy: createAppAuth,
    auth: {
      appId: githubAppId(),
      privateKey: githubPrivateKey(),
      installationId,
    },
    userAgent: "merge-court",
  });
  clients.set(installationId, client);
  return client;
}

export function verifyGitHubSignature(
  body: string,
  signature: string | null,
): boolean {
  if (!signature) return false;
  const expected =
    "sha256=" + createHmac("sha256", githubWebhookSecret()).update(body).digest("hex");
  const expectedBuffer = Buffer.from(expected, "utf8");
  const actualBuffer = Buffer.from(signature, "utf8");
  return (
    expectedBuffer.length === actualBuffer.length &&
    timingSafeEqual(expectedBuffer, actualBuffer)
  );
}

export async function getPullRequest(
  installationId: number,
  owner: string,
  repo: string,
  prNumber: number,
): Promise<PullRequestRecord> {
  const { data } = await installationClient(installationId).rest.pulls.get({
    owner,
    repo,
    pull_number: prNumber,
  });
  return {
    number: data.number,
    url: data.html_url,
    headSha: data.head.sha,
    title: data.title,
    body: data.body ?? "",
    draft: data.draft === true,
    state: data.state,
    merged: data.merged === true,
    contributor: data.user?.login?.toLowerCase() ?? "unknown",
    repoId: data.base.repo.id,
    repo: data.base.repo.full_name.toLowerCase(),
    private: data.base.repo.private === true,
  };
}

export async function getLinkedIssues(
  installationId: number,
  owner: string,
  repo: string,
  prNumber: number,
): Promise<GitHubIssueReference[]> {
  const result = await installationClient(installationId).graphql<GraphqlLinkedIssues>(
    `
      query MergeCourtLinkedIssues($owner: String!, $repo: String!, $number: Int!) {
        repository(owner: $owner, name: $repo) {
          pullRequest(number: $number) {
            closingIssuesReferences(first: 50) {
              nodes {
                number
                url
                state
                title
                repository { nameWithOwner }
              }
            }
          }
        }
      }
    `,
    { owner, repo, number: prNumber },
  );
  const nodes = result.repository?.pullRequest?.closingIssuesReferences.nodes ?? [];
  const currentRepo = `${owner}/${repo}`.toLowerCase();
  const deduped = new Map<string, GitHubIssueReference>();
  for (const node of nodes) {
    const repository = node.repository.nameWithOwner.toLowerCase();
    if (repository !== currentRepo) continue;
    const url = canonicalIssueUrl(node.url);
    deduped.set(url, {
      number: node.number,
      url,
      state: node.state.toLowerCase() === "open" ? "open" : "closed",
      title: node.title,
      repository,
    });
  }
  return [...deduped.values()].sort(
    (left, right) => left.number - right.number,
  );
}

export function splitOpenLinkedIssues(issues: GitHubIssueReference[]): {
  open: GitHubIssueReference[];
  closed: GitHubIssueReference[];
} {
  return {
    open: issues.filter((issue) => issue.state === "open"),
    closed: issues.filter((issue) => issue.state === "closed"),
  };
}

export function exceedsLinkedIssueLimit(issues: GitHubIssueReference[]): boolean {
  return issues.length > GITHUB_MAX_LINKED_ISSUES;
}

export async function getRepositoryPermission(
  installationId: number,
  owner: string,
  repo: string,
  username: string,
): Promise<string> {
  const { data } = await installationClient(installationId).request(
    "GET /repos/{owner}/{repo}/collaborators/{username}/permission",
    { owner, repo, username },
  );
  return String((data as { permission?: string }).permission ?? "none").toLowerCase();
}

export function canOverride(permission: string): boolean {
  return permission === "admin" || permission === "maintain";
}

export async function createCheckRun(
  installationId: number,
  owner: string,
  repo: string,
  headSha: string,
  input: CheckRunInput,
): Promise<CheckRunResult> {
  const { data } = await installationClient(installationId).rest.checks.create({
    owner,
    repo,
    name: input.name ?? GITHUB_CHECK_NAME,
    head_sha: headSha,
    status: input.status,
    ...(input.conclusion ? { conclusion: input.conclusion } : {}),
    ...(input.detailsUrl ? { details_url: input.detailsUrl } : {}),
    ...(input.status === "in_progress" ? { started_at: new Date().toISOString() } : {}),
    output: {
      title: input.title.slice(0, 255),
      summary: input.summary.slice(0, 65_535),
      text: (input.text ?? "").slice(0, 65_535),
    },
  });
  return { id: data.id, htmlUrl: data.html_url ?? "" };
}

export async function updateCheckRun(
  installationId: number,
  owner: string,
  repo: string,
  checkRunId: number,
  input: CheckRunInput,
): Promise<CheckRunResult> {
  const completedAt =
    input.status === "completed" ? new Date().toISOString() : undefined;
  const { data } = await installationClient(installationId).rest.checks.update({
    owner,
    repo,
    check_run_id: checkRunId,
    name: input.name ?? GITHUB_CHECK_NAME,
    status: input.status,
    ...(input.conclusion ? { conclusion: input.conclusion } : {}),
    ...(completedAt ? { completed_at: completedAt } : {}),
    ...(input.detailsUrl ? { details_url: input.detailsUrl } : {}),
    output: {
      title: input.title.slice(0, 255),
      summary: input.summary.slice(0, 65_535),
      text: (input.text ?? "").slice(0, 65_535),
    },
  });
  return { id: data.id, htmlUrl: data.html_url ?? "" };
}

export async function upsertStickyComment(input: {
  installationId: number;
  owner: string;
  repo: string;
  prNumber: number;
  commentId: number | null;
  body: string;
}): Promise<number> {
  const client = installationClient(input.installationId);
  const body = `${STICKY_COMMENT_MARKER}\n${input.body}`.slice(0, 65_535);
  if (input.commentId) {
    try {
      const { data } = await client.rest.issues.updateComment({
        owner: input.owner,
        repo: input.repo,
        comment_id: input.commentId,
        body,
      });
      return data.id;
    } catch (error) {
      if (!isNotFound(error)) throw error;
    }
  }
  const { data } = await client.rest.issues.createComment({
    owner: input.owner,
    repo: input.repo,
    issue_number: input.prNumber,
    body,
  });
  return data.id;
}

export async function getCurrentHeadSha(
  installationId: number,
  owner: string,
  repo: string,
  prNumber: number,
): Promise<string> {
  const { data } = await installationClient(installationId).rest.pulls.get({
    owner,
    repo,
    pull_number: prNumber,
  });
  return data.head.sha;
}

export async function listOpenPullRequests(
  installationId: number,
  owner: string,
  repo: string,
): Promise<Array<{ number: number; url: string; headSha: string; draft: boolean }>> {
  const client = installationClient(installationId);
  const pulls = await client.paginate(client.rest.pulls.list, {
    owner,
    repo,
    state: "open",
    per_page: 100,
  });
  return pulls.slice(0, 100).map((pull) => ({
    number: pull.number,
    url: pull.html_url,
    headSha: pull.head.sha,
    draft: pull.draft === true,
  }));
}

export function splitRepository(repoFullName: string): { owner: string; repo: string } {
  const [owner, repo, ...rest] = repoFullName.split("/");
  if (!owner || !repo || rest.length > 0) {
    throw new Error(`Invalid repository name: ${repoFullName}`);
  }
  return { owner, repo };
}

function canonicalIssueUrl(url: string): string {
  const match = url.match(
    /^https:\/\/github\.com\/([^/]+)\/([^/]+)\/issues\/([1-9][0-9]*)\/?$/i,
  );
  if (!match) throw new Error("GitHub returned an invalid issue URL");
  return `https://github.com/${match[1].toLowerCase()}/${match[2].toLowerCase()}/issues/${match[3]}`;
}

function isNotFound(error: unknown): boolean {
  return (
    error !== null &&
    error !== undefined &&
    typeof error === "object" &&
    "status" in error &&
    (error as { status?: number }).status === 404
  );
}
