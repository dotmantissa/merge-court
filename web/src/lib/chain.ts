import "server-only";

import { createAccount, createClient } from "genlayer-js";
import { studionet } from "genlayer-js/chains";
import { ExecutionResult } from "genlayer-js/types";

import { contractAddress, relayerKey } from "@/lib/env";

let chain:
  | {
      account: ReturnType<typeof createAccount>;
      client: ReturnType<typeof createClient>;
    }
  | undefined;

function courtClient() {
  if (!chain) {
    const account = createAccount(relayerKey());
    chain = {
      account,
      client: createClient({
        chain: studionet,
        account,
        endpoint: process.env.GENLAYER_RPC || "https://studio.genlayer.com/api",
      }),
    };
  }
  return chain;
}

export function relayerAddress() {
  return courtClient().account.address;
}

const WRITE_VALIDITY_SECONDS = 86_400;

export async function writeCourt(
  functionName: string,
  args: Array<string | bigint | number>,
  address: `0x${string}` = contractAddress(),
  value = 0n,
): Promise<`0x${string}`> {
  const { account, client } = courtClient();
  let fees;
  try {
    fees = await client.estimateTransactionFeesForWrite({
      account,
      address,
      functionName,
      args,
      value,
    });
  } catch (error) {
    console.warn(
      "GenLayer write fee simulation failed; using a baseline fee estimate",
      error instanceof Error ? error.message : error,
    );
    fees = await client.estimateTransactionFees();
  }
  return client.writeContract({
    account,
    address,
    functionName,
    args,
    value,
    validUntil:
      BigInt(Math.floor(Date.now() / 1000) + WRITE_VALIDITY_SECONDS),
    fees: {
      distribution: fees.distribution,
      messageAllocations: fees.messageAllocations,
      feeValue: fees.feeValue,
    },
  }) as Promise<`0x${string}`>;
}

export async function readCourt<T>(
  functionName: string,
  args: Array<string | bigint | number> = [],
  address: `0x${string}` = contractAddress(),
): Promise<T> {
  return courtClient().client.readContract({
    address,
    functionName,
    args,
    jsonSafeReturn: true,
  }) as Promise<T>;
}

export async function waitAccepted(hash: `0x${string}`) {
  const client = courtClient().client;
  const receipt = await client.waitForTransactionReceipt({
    hash: hash as Parameters<typeof client.waitForTransactionReceipt>[0]["hash"],
    waitUntil: "decided",
    interval: 3_000,
    retries: 80,
    fullTransaction: true,
  });
  if (receipt.txExecutionResultName !== ExecutionResult.FINISHED_WITH_RETURN) {
    throw new Error(
      `The GenLayer transaction did not finish successfully: ${
        receipt.txExecutionResultName ?? receipt.statusName ?? "unknown result"
      }`,
    );
  }
  return receipt;
}

export async function transactionState(hash: `0x${string}`) {
  const client = courtClient().client;
  return client.getTransaction({
    hash: hash as Parameters<typeof client.getTransaction>[0]["hash"],
  });
}

export async function appealTransaction(hash: `0x${string}`) {
  const client = courtClient().client;
  const canAppeal = await client.canAppeal({ txId: hash });
  if (!canAppeal) {
    throw new Error("This verdict is outside its appeal window");
  }
  const bond = await client.getMinAppealBond({ txId: hash });
  const result = await client.appealTransaction({
    txId: hash,
    value: bond,
  });
  return { bond, result };
}
