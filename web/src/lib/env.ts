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

