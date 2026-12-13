import { createHash } from "node:crypto";
import {
  chmod,
  mkdir,
  readFile,
  rename,
  writeFile,
} from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { config } from "dotenv";
import { createAccount, createClient } from "genlayer-js";
import { studionet } from "genlayer-js/chains";
import { ExecutionResult } from "genlayer-js/types";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
config({ path: resolve(root, ".env"), quiet: true });

async function previousDeployment() {
  try {
    return JSON.parse(
      await readFile(resolve(root, "deploy", "addresses.json"), "utf8"),
    );
  } catch {
    return null;
  }
}

function required(name) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} is not configured`);
  return value;
}

function privateKey() {
  const raw = required("DEPLOYER_KEY");
  const value = raw.startsWith("0x") ? raw : `0x${raw}`;
  if (!/^0x[0-9a-fA-F]{64}$/.test(value)) {
    throw new Error("DEPLOYER_KEY must be a 32 byte hex private key");
  }
  return value;
}

function contractAddress(receipt) {
  const candidates = [
    receipt.txDataDecoded?.contractAddress,
    receipt.recipient,
    receipt.to_address,
    receipt.to,
  ];
  const address = candidates.find(
    (value) => typeof value === "string" && /^0x[0-9a-fA-F]{40}$/.test(value),
  );
  if (!address) {
    throw new Error("The deployment receipt did not include a contract address");
  }
  return address;
}

async function updateEnvironment(path, values) {
  let text = "";
  try {
    text = await readFile(path, "utf8");
  } catch {
    text = "";
  }
  const lines = text.split(/\r?\n/);
  for (const [key, value] of Object.entries(values)) {
    const index = lines.findIndex((line) => line.startsWith(`${key}=`));
    if (index >= 0) lines[index] = `${key}=${value}`;
    else lines.push(`${key}=${value}`);
  }
  const normalized = `${lines.filter(Boolean).join("\n")}\n`;
  const temporary = `${path}.tmp`;
  await writeFile(temporary, normalized, { mode: 0o600 });
  await rename(temporary, path);
  await chmod(path, 0o600);
}

async function retry(label, operation, attempts = 20) {
  let lastError;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      return await operation();
    } catch (error) {
      lastError = error;
      if (attempt < attempts) {
        await new Promise((resolveDelay) => setTimeout(resolveDelay, 3_000));
      }
    }
  }
  throw new Error(`${label} failed: ${lastError?.message ?? lastError}`);
}

const codePath = resolve(root, "contracts", "MergeCourt.py");
const code = await readFile(codePath, "utf8");
const previous = await previousDeployment();
const runner = code.match(/"Depends":\s*"([^"]+)"/)?.[1];
if (!runner || runner.includes(":test") || runner.includes(":latest")) {
  throw new Error("The contract must use a pinned GenVM runner");
}

const account = createAccount(privateKey());
const endpoint = process.env.STUDIO_RPC?.trim() || "https://studio.genlayer.com/api";
const client = createClient({
  chain: studionet,
  account,
  endpoint,
});

const suppliedTransaction = process.argv[2]?.trim();
const resuming = /^0x[0-9a-fA-F]{64}$/.test(suppliedTransaction || "");
console.log(
  `${resuming ? "Verifying" : "Deploying"} Merge Court from ${account.address} on studionet`,
);
const deploymentFees = resuming
  ? undefined
  : await client.estimateTransactionFees();
const validUntil = BigInt(Math.floor(Date.now() / 1000) + 86_400);
const deploymentTransaction = resuming
  ? suppliedTransaction
  : await client.deployContract({
      code,
      args: [],
      validUntil,
      fees: {
        distribution: deploymentFees.distribution,
        feeValue: deploymentFees.feeValue,
      },
    });
console.log(`Deployment transaction: ${deploymentTransaction}`);

const receipt = await client.waitForTransactionReceipt({
  hash: deploymentTransaction,
  waitUntil: "decided",
  interval: 3_000,
  retries: 200,
  fullTransaction: true,
});

if (receipt.txExecutionResultName === ExecutionResult.FINISHED_WITH_ERROR) {
  throw new Error("Deployment execution finished with an error");
}
if (
  receipt.txExecutionResultName &&
  receipt.txExecutionResultName !== ExecutionResult.FINISHED_WITH_RETURN
) {
  throw new Error(
    `Deployment has an unexpected execution result: ${receipt.txExecutionResultName}`,
  );
}

const address = contractAddress(receipt);
const schema = await retry("Contract schema verification", () =>
  client.getContractSchema(address),
);
const deployedCode = await retry("Contract source verification", () =>
  client.getContractCode(address),
);
const initialCaseCount = await retry("Initial state verification", () =>
  client.readContract({
    address,
    functionName: "get_case_count",
    args: [],
    jsonSafeReturn: true,
  }),
);

const initialReviewCount = await retry("Initial review state verification", () =>
  client.readContract({
    address,
    functionName: "get_review_count",
    args: [],
    jsonSafeReturn: true,
  }),
);

if (Number(initialCaseCount) !== 0) {
  throw new Error(`Unexpected initial case count: ${initialCaseCount}`);
}
if (Number(initialReviewCount) !== 0) {
  throw new Error(`Unexpected initial review count: ${initialReviewCount}`);
}
const sourceSha256 = createHash("sha256").update(code).digest("hex");
const deployedSourceSha256 = createHash("sha256")
  .update(String(deployedCode))
  .digest("hex");
if (deployedSourceSha256 !== sourceSha256) {
  throw new Error("The deployed source does not match contracts/MergeCourt.py");
}

const methods = Object.keys(schema?.methods || {});
const expectedMethods = [
  "adjudicate",
  "adjudicate_review",
  "cancel_case",
  "file_case",
  "file_review",
  "get_case",
  "get_case_count",
  "get_cases",
  "get_contributor_reputation",
  "get_pr_case",
  "get_pr_reviews",
  "get_review",
  "get_review_by_head",
  "get_review_count",
  "get_reviews",
  "set_config",
];
for (const method of expectedMethods) {
  if (!JSON.stringify(schema).includes(`"${method}"`)) {
    throw new Error(`The deployed schema is missing ${method}`);
  }
}

const metadata = {
  network: "studionet",
  contractName: "MergeCourt",
  contractAddress: address,
  deployerAddress: account.address,
  deploymentTransaction,
  deployedAt: new Date().toISOString(),
  runner,
  sourceSha256,
  initialCaseCount: Number(initialCaseCount),
  initialReviewCount: Number(initialReviewCount),
  legacyAddress:
    previous?.legacyAddress ??
    (previous?.contractAddress && previous.contractAddress !== address
      ? previous.contractAddress
      : null),
  schemaMethodCount: methods.length,
  executionResult:
    receipt.txExecutionResultName || "verified through source, schema, and state",
};

const addressPath = resolve(root, "deploy", "addresses.json");
await mkdir(dirname(addressPath), { recursive: true });
await writeFile(addressPath, `${JSON.stringify(metadata, null, 2)}\n`);
await updateEnvironment(resolve(root, ".env"), {
  CONTRACT_ADDRESS: address,
  ...(metadata.legacyAddress
    ? { GENLAYER_LEGACY_CONTRACT_ADDRESS: metadata.legacyAddress }
    : {}),
});
await updateEnvironment(resolve(root, "web", ".env.local"), {
  GENLAYER_CONTRACT_ADDRESS: address,
  NEXT_PUBLIC_GENLAYER_CONTRACT_ADDRESS: address,
  ...(metadata.legacyAddress
    ? { GENLAYER_LEGACY_CONTRACT_ADDRESS: metadata.legacyAddress }
    : {}),
});

console.log(`Merge Court deployed at ${address}`);
console.log("Schema, source, and initial state verified");
