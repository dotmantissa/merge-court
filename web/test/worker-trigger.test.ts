import assert from "node:assert/strict";
import test from "node:test";

import { workerTriggerAuthorized } from "../src/lib/worker-trigger.ts";

test("authorizes a matching worker trigger bearer token", () => {
  assert.equal(workerTriggerAuthorized("Bearer worker-secret", "worker-secret"), true);
});

test("rejects missing, empty, or mismatched worker trigger tokens", () => {
  assert.equal(workerTriggerAuthorized(null, "worker-secret"), false);
  assert.equal(workerTriggerAuthorized("", "worker-secret"), false);
  assert.equal(workerTriggerAuthorized("Bearer wrong-secret", "worker-secret"), false);
  assert.equal(workerTriggerAuthorized("worker-secret", "worker-secret"), false);
  assert.equal(workerTriggerAuthorized("Bearer worker-secret", undefined), false);
  assert.equal(workerTriggerAuthorized("Bearer worker-secret", "   "), false);
});
