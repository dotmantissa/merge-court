import assert from "node:assert/strict";
import test from "node:test";

import {
  installationRepositories,
  installationSuspendedAt,
  planPullRequestJob,
  type PullRequestWebhookPayload,
} from "../src/lib/github-webhook.ts";

function payload(
  overrides: Partial<PullRequestWebhookPayload> = {},
): PullRequestWebhookPayload {
  return {
    action: "opened",
    installation: { id: 11 },
    repository: {
      id: 22,
      full_name: "Acme/Widgets",
      private: false,
      owner: { id: 33, login: "Acme", type: "Organization" },
    },
    pull_request: {
      number: 7,
      html_url: "https://github.com/acme/widgets/pull/7",
      draft: false,
      state: "open",
      head: { sha: "A".repeat(40) },
      base: {
        repo: { id: 22, full_name: "Acme/Widgets", private: false },
      },
    },
    sender: { login: "Octavia", id: 44 },
    ...overrides,
  };
}

test("plans a review for every eligible pull request event", () => {
  for (const action of [
    "opened",
    "reopened",
    "ready_for_review",
    "synchronize",
    "edited",
  ]) {
    const result = planPullRequestJob(payload({ action }));
    assert.ok("plan" in result);
    if ("plan" in result) {
      assert.equal(result.plan.kind, "review");
      assert.equal(result.plan.headSha, "a".repeat(40));
      assert.equal(result.plan.repo, "acme/widgets");
      assert.equal(result.plan.actorLogin, "octavia");
    }
  }
});

test("draft and private pull requests are ignored", () => {
  const draft = payload();
  draft.pull_request.draft = true;
  assert.deepEqual(planPullRequestJob(draft), {
    ignored: "draft pull request",
  });

  const privateRepo = payload();
  privateRepo.repository.private = true;
  assert.deepEqual(planPullRequestJob(privateRepo), {
    ignored: "private repositories are not supported",
  });
});

test("maintainer labels map to override and retry jobs", () => {
  const override = planPullRequestJob(
    payload({ action: "labeled", label: { name: "merge-court:override" } }),
  );
  const retry = planPullRequestJob(
    payload({ action: "labeled", label: { name: "merge-court:retry" } }),
  );
  const removed = planPullRequestJob(
    payload({ action: "unlabeled", label: { name: "merge-court:override" } }),
  );

  assert.ok("plan" in override && override.plan.kind === "override");
  assert.ok("plan" in retry && retry.plan.kind === "retry");
  assert.ok("plan" in removed && removed.plan.kind === "override");
});

test("installation scans include public repositories only", () => {
  const publicRepo = {
    id: 1,
    full_name: "acme/public",
    private: false,
  };
  const privateRepo = {
    id: 2,
    full_name: "acme/private",
    private: true,
  };
  const repos = installationRepositories("installation", {
    action: "created",
    installation: {
      id: 1,
      account: { id: 2, login: "acme", type: "Organization" },
      repository_selection: "all",
    },
    repositories: [publicRepo, privateRepo],
  });
  assert.deepEqual(repos, [publicRepo]);
  assert.equal(installationSuspendedAt("deleted") instanceof Date, true);
  assert.equal(installationSuspendedAt("suspend") instanceof Date, true);
  assert.equal(installationSuspendedAt("unsuspend"), null);
  assert.equal(installationSuspendedAt("created"), null);
});
