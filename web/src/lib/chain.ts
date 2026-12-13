import "server-only";

import { createAccount, createClient } from "genlayer-js";
import { studionet } from "genlayer-js/chains";
import {
  ExecutionResult,
  TransactionStatus,
} from "genlayer-js/types";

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

export async function writeCourt(
  functionName: string,
  args: Array<string | bigint | number>,
  address: `0x${string}` = contractAddress(),
  value = 0n,
): Promise<`0x${string}`> {
  return courtClient().client.writeContract({
    address,
    functionName,
    args,
    value,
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
    status: TransactionStatus.ACCEPTED,
    interval: 3_000,
    retries: 80,
  });
  if (
    receipt.txExecutionResultName === ExecutionResult.FINISHED_WITH_ERROR
  ) {
    throw new Error("The GenLayer transaction was accepted with an execution error");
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
