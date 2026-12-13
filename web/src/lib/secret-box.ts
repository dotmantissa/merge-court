import "server-only";

import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

const PREFIX = "mc1";

function encryptionKey(): Buffer {
  const material =
    process.env.GITHUB_APP_CONFIG_KEY?.trim() ||
    process.env.PRIVY_APP_SECRET?.trim();
  if (!material) {
    throw new Error(
      "GITHUB_APP_CONFIG_KEY or PRIVY_APP_SECRET is required to store GitHub App credentials",
    );
  }
  return createHash("sha256")
    .update("merge-court:github-app-credentials:v1\0")
    .update(material)
    .digest();
}

export function encryptCredential(value: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const encrypted = Buffer.concat([
    cipher.update(value, "utf8"),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return [
    PREFIX,
    iv.toString("base64url"),
    tag.toString("base64url"),
    encrypted.toString("base64url"),
  ].join(":");
}

export function decryptCredential(value: string): string {
  const [prefix, ivValue, tagValue, encryptedValue] = value.split(":");
  if (!prefix || prefix !== PREFIX || !ivValue || !tagValue || !encryptedValue) {
    throw new Error("The stored GitHub App credential is invalid");
  }
  try {
    const decipher = createDecipheriv(
      "aes-256-gcm",
      encryptionKey(),
      Buffer.from(ivValue, "base64url"),
    );
    decipher.setAuthTag(Buffer.from(tagValue, "base64url"));
    return Buffer.concat([
      decipher.update(Buffer.from(encryptedValue, "base64url")),
      decipher.final(),
    ]).toString("utf8");
  } catch {
    throw new Error("The stored GitHub App credential could not be decrypted");
  }
}
