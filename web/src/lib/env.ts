import "server-only";

const addressPattern = /^0x[0-9a-fA-F]{40}$/;
const keyPattern = /^0x[0-9a-fA-F]{64}$/;

export function requiredEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`${name} is not configured`);
  }
  return value;
}

export function contractAddress(): `0x${string}` {
  const value = requiredEnv("GENLAYER_CONTRACT_ADDRESS");
  if (!addressPattern.test(value)) {
    throw new Error("GENLAYER_CONTRACT_ADDRESS is invalid");
  }
  return value as `0x${string}`;
}

export function legacyContractAddress(): `0x${string}` {
  const value = requiredEnv("GENLAYER_LEGACY_CONTRACT_ADDRESS");
  if (!addressPattern.test(value)) {
    throw new Error("GENLAYER_LEGACY_CONTRACT_ADDRESS is invalid");
  }
  return value as `0x${string}`;
}

export function optionalLegacyContractAddress(): `0x${string}` | null {
  const value = process.env.GENLAYER_LEGACY_CONTRACT_ADDRESS?.trim();
  if (!value) return null;
  if (!addressPattern.test(value)) {
    throw new Error("GENLAYER_LEGACY_CONTRACT_ADDRESS is invalid");
  }
  return value as `0x${string}`;
}

export function relayerKey(): `0x${string}` {
  const raw = requiredEnv("GENLAYER_RELAYER_KEY");
  const value = raw.startsWith("0x") ? raw : `0x${raw}`;
  if (!keyPattern.test(value)) {
    throw new Error("GENLAYER_RELAYER_KEY is invalid");
  }
  return value as `0x${string}`;
}

export const GITHUB_CHECK_NAME = "Merge Court: Issue Resolution";
export const GITHUB_OVERRIDE_LABEL = "merge-court:override";
export const GITHUB_RETRY_LABEL = "merge-court:retry";
export const GITHUB_MAX_LINKED_ISSUES = 10;

export function githubAppId(): number {
  const raw = requiredEnv("GITHUB_APP_ID");
  if (!/^[1-9][0-9]*$/.test(raw) || !Number.isSafeInteger(Number(raw))) {
    throw new Error("GITHUB_APP_ID is invalid");
  }
  return Number(raw);
}

export function githubPrivateKey(): string {
  const raw = requiredEnv("GITHUB_APP_PRIVATE_KEY");
  const value = raw.includes("BEGIN") ? raw.replace(/\\n/g, "\n") : raw;
  if (!value.includes("PRIVATE KEY")) {
    throw new Error("GITHUB_APP_PRIVATE_KEY is invalid");
  }
  return value;
}

export function githubWebhookSecret(): string {
  return requiredEnv("GITHUB_WEBHOOK_SECRET");
}

export function publicAppUrl(): string {
  const raw = requiredEnv("PUBLIC_APP_URL").replace(/\/+$/, "");
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    throw new Error("PUBLIC_APP_URL is invalid");
  }
  if (!["http:", "https:"].includes(parsed.protocol)) {
    throw new Error("PUBLIC_APP_URL must use HTTP or HTTPS");
  }
  return raw;
}

export function githubAppSlug(): string {
  return requiredEnv("GITHUB_APP_SLUG");
}

