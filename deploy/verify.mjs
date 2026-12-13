import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { config } from "dotenv";
import { createClient } from "genlayer-js";
import { studionet } from "genlayer-js/chains";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
config({ path: resolve(root, ".env"), quiet: true });

const metadata = JSON.parse(
  await readFile(resolve(root, "deploy", "addresses.json"), "utf8"),
);
const address = metadata.contractAddress;
if (!/^0x[0-9a-fA-F]{40}$/.test(address)) {
  throw new Error("deploy/addresses.json has an invalid contract address");
}

const client = createClient({
  chain: studionet,
  endpoint:
    process.env.STUDIO_RPC?.trim() || "https://studio.genlayer.com/api",
});
const source = await readFile(resolve(root, "contracts", "MergeCourt.py"), "utf8");

const [
  schema,
  deployedCode,
  count,
  reviewCount,
  missingCase,
  missingReview,
  cases,
  reviews,
  prCase,
  prReviews,
  reviewByHead,
  reputation,
] =
  await Promise.all([
    client.getContractSchema(address),
    client.getContractCode(address),
    client.readContract({
      address,
      functionName: "get_case_count",
      args: [],
      jsonSafeReturn: true,
    }),
    client.readContract({
      address,
      functionName: "get_review_count",
      args: [],
      jsonSafeReturn: true,
    }),
    client.readContract({
      address,
      functionName: "get_case",
      args: [0],
      jsonSafeReturn: true,
    }),
    client.readContract({
      address,
      functionName: "get_review",
      args: [0],
      jsonSafeReturn: true,
    }),
    client.readContract({
      address,
      functionName: "get_cases",
      args: [0, 1],
      jsonSafeReturn: true,
    }),
    client.readContract({
      address,
      functionName: "get_reviews",
      args: [0, 1],
      jsonSafeReturn: true,
    }),
    client.readContract({
      address,
      functionName: "get_pr_case",
      args: ["not a pull request"],
      jsonSafeReturn: true,
    }),
    client.readContract({
      address,
      functionName: "get_pr_reviews",
      args: ["not a pull request", 0, 1],
      jsonSafeReturn: true,
    }),
    client.readContract({
      address,
      functionName: "get_review_by_head",
      args: ["not a pull request", "not a sha"],
      jsonSafeReturn: true,
    }),
    client.readContract({
      address,
      functionName: "get_contributor_reputation",
      args: ["merge_court_read_only_check"],
      jsonSafeReturn: true,
    }),
  ]);

const methods = Object.keys(schema?.methods || {}).sort();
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
].sort();
if (JSON.stringify(methods) !== JSON.stringify(expectedMethods)) {
  throw new Error(`Unexpected contract schema: ${methods.join(", ")}`);
}

const localHash = createHash("sha256").update(source).digest("hex");
const deployedHash = createHash("sha256")
  .update(String(deployedCode))
  .digest("hex");
if (localHash !== deployedHash || localHash !== metadata.sourceSha256) {
  throw new Error("The local, deployed, and recorded source hashes do not match");
}
if (!Number.isSafeInteger(Number(count)) || Number(count) < 0) {
  throw new Error(`Invalid case count: ${count}`);
}
if (!Number.isSafeInteger(Number(reviewCount)) || Number(reviewCount) < 0) {
  throw new Error(`Invalid review count: ${reviewCount}`);
}
if (missingCase?.exists !== false) {
  throw new Error("get_case did not return the expected missing case result");
}
if (missingReview?.exists !== false) {
  throw new Error("get_review did not return the expected missing review result");
}
if (!Array.isArray(cases)) {
  throw new Error("get_cases did not return an array");
}
if (!Array.isArray(reviews)) {
  throw new Error("get_reviews did not return an array");
}
if (Number(prCase) !== 0) {
  throw new Error("get_pr_case did not safely reject an invalid URL");
}
if (!Array.isArray(prReviews)) {
  throw new Error("get_pr_reviews did not safely reject an invalid URL");
}
if (reviewByHead?.exists !== false) {
  throw new Error("get_review_by_head did not safely reject invalid input");
}
if (reputation?.exists !== false) {
  throw new Error("The read only verification identity unexpectedly has reputation");
}

console.log(`Verified Merge Court at ${address}`);
console.log(`Sixteen schema methods and ten view methods passed on studionet`);
console.log(`Current case count: ${Number(count)}`);
console.log(`Current review count: ${Number(reviewCount)}`);
