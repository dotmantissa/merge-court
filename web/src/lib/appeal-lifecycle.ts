import {
  appealFailureMessage,
  appealResolution,
  type ReviewTransaction,
} from "./review-transaction";
import type { AppealStatus } from "./types";

export type StoredAppeal = {
  id: string;
  appealTx: string;
  status: AppealStatus;
};

export type AppealChainRuling = {
  exists?: boolean;
  verdict?: unknown;
  [key: string]: unknown;
};

export type AppealLifecycleDependencies<TChainRuling extends AppealChainRuling> = {
  getLatestAppeal: (caseId: string) => Promise<StoredAppeal | null>;
  pollTransaction: (hash: `0x${string}`) => Promise<ReviewTransaction>;
  readRuling: (chainCaseId: number) => Promise<TChainRuling>;
  markAppeal: (appealId: string, status: AppealStatus, error?: string) => Promise<void>;
  saveRuling: (chainRuling: TChainRuling) => Promise<void>;
  restoreOriginalRuling: () => Promise<void>;
};

export type AppealLifecycleResult = "pending" | "completed" | "failed" | null;

function hasRuling<TChainRuling extends AppealChainRuling>(
  chainRuling: TChainRuling,
): boolean {
  return chainRuling.exists === true && Boolean(chainRuling.verdict);
}

export async function syncAppealLifecycle<
  TChainRuling extends AppealChainRuling,
>(input: {
  caseId: string;
  chainCaseId: number;
  dependencies: AppealLifecycleDependencies<TChainRuling>;
}): Promise<AppealLifecycleResult> {
  const appeal = await input.dependencies.getLatestAppeal(input.caseId);
  if (!appeal) return null;

  if (appeal.status === "submitted") {
    await input.dependencies.markAppeal(appeal.id, "processing");
  }

  const transaction = await input.dependencies.pollTransaction(
    appeal.appealTx as `0x${string}`,
  );
  const resolution = appealResolution(transaction);
  if (resolution === "pending") return "pending";

  const failureMessage = appealFailureMessage(transaction);
  let chainRuling: TChainRuling | null = null;
  try {
    chainRuling = await input.dependencies.readRuling(input.chainCaseId);
  } catch {
    await input.dependencies.markAppeal(
      appeal.id,
      "failed",
      failureMessage,
    );
    await input.dependencies.restoreOriginalRuling();
    return "failed";
  }

  if (resolution === "succeeded" && chainRuling && hasRuling(chainRuling)) {
    await input.dependencies.markAppeal(appeal.id, "completed");
    await input.dependencies.saveRuling(chainRuling);
    return "completed";
  }

  const message =
    resolution === "failed"
      ? failureMessage
      : "The appeal finished without a new ruling. The original ruling remains in effect.";
  await input.dependencies.markAppeal(appeal.id, "failed", message);
  await input.dependencies.restoreOriginalRuling();
  return "failed";
}
