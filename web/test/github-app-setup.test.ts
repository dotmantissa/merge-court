import assert from "node:assert/strict";
import test from "node:test";

import {
  GITHUB_APP_EVENTS,
  GITHUB_APP_PERMISSIONS,
  buildGitHubAppManifest,
  githubAppCreateUrl,
  githubAppInstallUrl,
} from "../src/lib/github-app-setup.ts";

test("builds a public GitHub App manifest for the deployment", () => {
  const manifest = buildGitHubAppManifest("https://mergecourtv2.vercel.app/");

  assert.equal(manifest.url, "https://mergecourtv2.vercel.app");
  assert.equal(
    manifest.hook_attributes.url,
    "https://mergecourtv2.vercel.app/api/github/webhook",
  );
  assert.equal(
    manifest.redirect_url,
    "https://mergecourtv2.vercel.app/api/github/app/callback",
  );
  assert.equal(
    manifest.setup_url,
    "https://mergecourtv2.vercel.app/connect?installed=1",
  );
  assert.equal(manifest.public, true);
  assert.deepEqual(manifest.default_permissions, GITHUB_APP_PERMISSIONS);
  assert.equal(manifest.default_permissions.pull_requests, "write");
  assert.ok(!manifest.default_events.includes("installation"));
  assert.ok(!manifest.default_events.includes("installation_repositories"));
  assert.deepEqual(manifest.default_events, [...GITHUB_APP_EVENTS]);
  assert.deepEqual(manifest.default_events, ["pull_request"]);
});

test("builds safe GitHub installation and app creation links", () => {
  assert.equal(
    githubAppInstallUrl("merge-court"),
    "https://github.com/apps/merge-court/installations/new",
  );
  assert.equal(
    githubAppCreateUrl("personal"),
    "https://github.com/settings/apps/new",
  );
  assert.equal(
    githubAppCreateUrl("organization", "Acme-Labs"),
    "https://github.com/organizations/Acme-Labs/settings/apps/new",
  );
  assert.throws(() => githubAppInstallUrl("../escape"), /slug is invalid/);
  assert.throws(
    () => githubAppCreateUrl("organization", "bad/org"),
    /valid GitHub organization/,
  );
});
