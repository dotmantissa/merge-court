import assert from "node:assert/strict";
import test from "node:test";

import { decryptCredential, encryptCredential } from "../src/lib/secret-box.ts";

process.env.GITHUB_APP_CONFIG_KEY = "test-credential-encryption-key";

test("encrypts GitHub App credentials and rejects tampering", () => {
  const plaintext = "-----BEGIN PRIVATE KEY-----\nsecret\n-----END PRIVATE KEY-----";
  const encrypted = encryptCredential(plaintext);

  assert.notEqual(encrypted, plaintext);
  assert.equal(decryptCredential(encrypted), plaintext);

  const tampered = `${encrypted.slice(0, -2)}aa`;
  assert.throws(() => decryptCredential(tampered), /could not be decrypted/);
});
