import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import test from "node:test";

import {
  canOverride,
  splitRepository,
  verifyGitHubSignature,
} from "../src/lib/github-app.ts";

process.env.GITHUB_WEBHOOK_SECRET = "test-webhook-secret";

test("webhook signatures are verified with a timing-safe HMAC comparison", async () => {
  const body = JSON.stringify({ action: "opened" });
  const signature = `sha256=${createHmac("sha256", "test-webhook-secret")
    .update(body)
    .digest("hex")}`;

  assert.equal(await verifyGitHubSignature(body, signature), true);
  assert.equal(await verifyGitHubSignature(`${body} `, signature), false);
  assert.equal(await verifyGitHubSignature(body, "sha256=deadbeef"), false);
  assert.equal(await verifyGitHubSignature(body, null), false);
});

test("only repository users with maintainer-level permission can override", () => {
  assert.equal(canOverride("admin"), true);
  assert.equal(canOverride("maintain"), true);
  assert.equal(canOverride("write"), false);
  assert.equal(canOverride("triage"), false);
  assert.equal(canOverride("read"), false);
  assert.equal(canOverride("none"), false);
});

test("repository names must contain exactly an owner and repo", () => {
  assert.deepEqual(splitRepository("Acme/Widgets"), {
    owner: "Acme",
    repo: "Widgets",
  });
  assert.throws(() => splitRepository("widgets"), /Invalid repository name/);
  assert.throws(() => splitRepository("acme/widgets/extra"), /Invalid repository name/);
});
