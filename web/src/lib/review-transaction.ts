import { Buffer } from "node:buffer";

type ValidatorResult = {
  vote?: string;
  result?: string;
  execution_result?: string;
};

export type ReviewTransaction = {
  status?: number | string;
  statusName?: string;
  resultName?: string;
  txExecutionResultName?: string;
  consensus_data?: {
    validators?: ValidatorResult[];
  };
};

const statusByNumber: Record<string, string> = {
  "0": "UNINITIALIZED",
  "1": "PENDING",
  "2": "PROPOSING",
  "3": "COMMITTING",
  "4": "REVEALING",
  "5": "ACCEPTED",
  "6": "UNDETERMINED",
  "7": "FINALIZED",
  "8": "CANCELED",
  "9": "APPEAL_REVEALING",
  "10": "APPEAL_COMMITTING",
  "11": "READY_TO_FINALIZE",
  "12": "VALIDATORS_TIMEOUT",
  "13": "LEADER_TIMEOUT",
};

const decidedStatuses = new Set([
  "ACCEPTED",
  "UNDETERMINED",
  "FINALIZED",
  "CANCELED",
  "VALIDATORS_TIMEOUT",
  "LEADER_TIMEOUT",
]);

function transactionStatus(transaction: ReviewTransaction): string {
  if (transaction.statusName) return transaction.statusName.toUpperCase();
  return (
    statusByNumber[String(transaction.status)] ??
    String(transaction.status ?? "").toUpperCase()
  );
}

function decodeValidatorResult(value: string | undefined): string {
  if (!value) return "";
  try {
    return Buffer.from(value, "base64")
      .toString("utf8")
      .replace(/^[\x00-\x1f]+/, "")
      .trim();
  } catch {
    return "";
  }
}

function validatorError(transaction: ReviewTransaction): string {
  const validators = transaction.consensus_data?.validators ?? [];
  for (const validator of validators) {
    if (
      validator.vote?.toLowerCase() !== "agree" ||
      validator.execution_result?.toUpperCase() !== "ERROR"
    ) {
      continue;
    }
    const message = decodeValidatorResult(validator.result);
    if (message) return message;
  }
  return "";
}

export function isDecidedReviewTransaction(
  transaction: ReviewTransaction,
): boolean {
  return decidedStatuses.has(transactionStatus(transaction));
}

export type AppealResolution = "pending" | "succeeded" | "failed";

export function appealResolution(
  transaction: ReviewTransaction,
): AppealResolution {
  if (!isDecidedReviewTransaction(transaction)) return "pending";
  if (
    transaction.txExecutionResultName === "FINISHED_WITH_ERROR" ||
    ["CANCELED", "UNDETERMINED", "VALIDATORS_TIMEOUT", "LEADER_TIMEOUT"].includes(
      transactionStatus(transaction),
    )
  ) {
    return "failed";
  }
  return "succeeded";
}

export function appealFailureMessage(transaction: ReviewTransaction): string {
  const status = transactionStatus(transaction);
  if (transaction.txExecutionResultName === "FINISHED_WITH_ERROR") {
    return "The appeal transaction failed before the ruling could be refreshed.";
  }
  if (status === "VALIDATORS_TIMEOUT" || status === "LEADER_TIMEOUT") {
    return "The appeal validator round timed out. The original ruling remains in effect.";
  }
  if (status === "CANCELED" || status === "UNDETERMINED") {
    return "The appeal validator round ended without a new ruling. The original ruling remains in effect.";
  }
  return "The appeal finished without refreshing the ruling. The original ruling remains in effect.";
}

export function reviewFailureMessage(transaction: ReviewTransaction): string {
  const status = transactionStatus(transaction);
  const detail = validatorError(transaction);

  if (detail.includes("[TRANSIENT] GitHub")) {
    return "GitHub was temporarily unavailable while validators read the evidence. The case is safe to retry.";
  }
  if (detail.includes("[TRANSIENT]")) {
    const message = detail.split("[TRANSIENT]").pop()?.trim();
    return message
      ? `${message}. The case is safe to retry.`
      : "A temporary service problem stopped the review. The case is safe to retry.";
  }
  if (detail.includes("[EXPECTED]")) {
    return detail.split("[EXPECTED]").pop()?.trim() || "The review was rejected";
  }
  if (status === "VALIDATORS_TIMEOUT" || status === "LEADER_TIMEOUT") {
    return "The validator round timed out before reaching a ruling. The case is safe to retry.";
  }
  if (status === "CANCELED" || status === "UNDETERMINED") {
    return "The validator round ended without a ruling. The case is safe to retry.";
  }
  if (transaction.txExecutionResultName === "FINISHED_WITH_ERROR") {
    return "The contract review stopped before a ruling was recorded. The case is safe to retry.";
  }
  return "The review finished without recording a ruling. The case is safe to retry.";
}
