import "server-only";

import type { GitHubPreview } from "@/lib/types";

type GitHubRef = {
  owner: string;
  repo: string;
  number: number;
  url: string;
};

const issuePattern =
  /^https:\/\/github\.com\/([A-Za-z0-9-]{1,39})\/([A-Za-z0-9_.-]{1,100})\/issues\/([1-9][0-9]*)\/?$/;
const pullPattern =
  /^https:\/\/github\.com\/([A-Za-z0-9-]{1,39})\/([A-Za-z0-9_.-]{1,100})\/pull\/([1-9][0-9]*)\/?$/;

export class GitHubInputError extends Error {}

function parse(url: string, kind: "issue" | "pull"): GitHubRef {
  const match = url.trim().match(kind === "issue" ? issuePattern : pullPattern);
  if (!match) {
    throw new GitHubInputError(
      kind === "issue"
        ? "Paste a public GitHub issue URL"
        : "Paste a public GitHub pull request URL",
    );
  }
  const owner = match[1].toLowerCase();
  const repo = match[2].toLowerCase();
  const segment = kind === "issue" ? "issues" : "pull";
  return {
    owner,
    repo,
    number: Number(match[3]),
    url: `https://github.com/${owner}/${repo}/${segment}/${match[3]}`,
  };
}

async function githubJson<T>(path: string): Promise<T> {
  const token = process.env.GITHUB_TOKEN?.trim();
  const response = await fetch(`https://api.github.com${path}`, {
    headers: {
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "Merge-Court",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    next: { revalidate: 30 },
  });
  if (response.status === 404) {
    throw new GitHubInputError("GitHub could not find that public record");
  }
  if (response.status === 403 || response.status === 429) {
    throw new Error("GitHub is busy right now. Try again in a moment.");
  }
  if (!response.ok) {
    throw new Error(`GitHub request failed with status ${response.status}`);
  }
  return (await response.json()) as T;
}

function text(value: unknown, limit: number): string {
  return typeof value === "string" ? value.trim().slice(0, limit) : "";
}

export async function fetchGitHubPreview(
  issueUrl: string,
  prUrl: string,
): Promise<GitHubPreview> {
  const issueRef = parse(issueUrl, "issue");
  const pullRef = parse(prUrl, "pull");
  if (
    issueRef.owner !== pullRef.owner ||
    issueRef.repo !== pullRef.repo
  ) {
    throw new GitHubInputError(
      "The issue and pull request need to live in the same repository",
    );
  }
  const base = `/repos/${issueRef.owner}/${issueRef.repo}`;
  const [issue, pull, files] = await Promise.all([
    githubJson<Record<string, unknown>>(`${base}/issues/${issueRef.number}`),
    githubJson<Record<string, unknown>>(`${base}/pulls/${pullRef.number}`),
    githubJson<Array<Record<string, unknown>>>(
      `${base}/pulls/${pullRef.number}/files?per_page=100`,
    ),
  ]);

  const issueUser =
    typeof issue.user === "object" && issue.user
      ? (issue.user as Record<string, unknown>)
      : {};
  const pullUser =
    typeof pull.user === "object" && pull.user
      ? (pull.user as Record<string, unknown>)
      : {};
  const head =
    typeof pull.head === "object" && pull.head
      ? (pull.head as Record<string, unknown>)
      : {};
  const headSha = text(head.sha, 64);
  const checks = headSha
    ? await githubJson<{ check_runs?: Array<Record<string, unknown>> }>(
        `${base}/commits/${headSha}/check-runs?per_page=100`,
      )
    : { check_runs: [] };
  const runs = Array.isArray(checks.check_runs) ? checks.check_runs : [];
  const failing = runs.some((run) => {
    const conclusion = text(run.conclusion, 40);
    return !["", "success", "neutral", "skipped"].includes(conclusion);
  });
  const pending = runs.some((run) => text(run.status, 40) !== "completed");
  const checkState: GitHubPreview["checks"]["state"] =
    runs.length === 0
      ? "not reported"
      : failing
        ? "failing"
        : pending
          ? "pending"
          : "passing";

  return {
    repo: `${issueRef.owner}/${issueRef.repo}`,
    issue: {
      number: issueRef.number,
      title: text(issue.title, 300),
      body: text(issue.body, 4000),
      state: text(issue.state, 30),
      url: issueRef.url,
      author: text(issueUser.login, 80),
      comments: Number(issue.comments ?? 0),
    },
    pull: {
      number: pullRef.number,
      title: text(pull.title, 300),
      body: text(pull.body, 4000),
      state: text(pull.state, 30),
      url: pullRef.url,
      author: text(pullUser.login, 80),
      draft: pull.draft === true,
      merged: pull.merged === true,
      additions: Number(pull.additions ?? 0),
      deletions: Number(pull.deletions ?? 0),
      changedFiles: Number(pull.changed_files ?? 0),
      headSha,
      updatedAt: text(pull.updated_at, 40),
    },
    files: files.slice(0, 100).map((file) => ({
      filename: text(file.filename, 300),
      status: text(file.status, 40),
      additions: Number(file.additions ?? 0),
      deletions: Number(file.deletions ?? 0),
    })),
    checks: { state: checkState, total: runs.length },
  };
}

export function normalizeGitHubPair(issueUrl: string, prUrl: string) {
  const issue = parse(issueUrl, "issue");
  const pull = parse(prUrl, "pull");
  if (issue.owner !== pull.owner || issue.repo !== pull.repo) {
    throw new GitHubInputError(
      "The issue and pull request need to live in the same repository",
    );
  }
  return {
    issueUrl: issue.url,
    prUrl: pull.url,
    repo: `${issue.owner}/${issue.repo}`,
  };
}

