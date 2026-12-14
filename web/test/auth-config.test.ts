import assert from "node:assert/strict";
import test from "node:test";

import { hasConfiguredPrivyAppId } from "../src/lib/auth-config.ts";

test("detects configured Privy app IDs", () => {
  assert.equal(hasConfiguredPrivyAppId("clabcdefghijklmnopqrstuvwx"), true);
  assert.equal(hasConfiguredPrivyAppId("  clabcdefghijklmnopqrstuvwx  "), true);
});

test("rejects missing or placeholder Privy app IDs", () => {
  assert.equal(hasConfiguredPrivyAppId(undefined), false);
  assert.equal(hasConfiguredPrivyAppId(null), false);
  assert.equal(hasConfiguredPrivyAppId(""), false);
  assert.equal(hasConfiguredPrivyAppId("   "), false);
  assert.equal(hasConfiguredPrivyAppId("cl00000000000000000000000"), false);
});
