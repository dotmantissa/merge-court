import { timingSafeEqual } from "node:crypto";

export const WORKER_TRIGGER_KINDS = [
  "review",
  "installation_scan",
  "override",
  "retry",
] as const;

export type WorkerTriggerKind = (typeof WORKER_TRIGGER_KINDS)[number];

export function workerTriggerAuthorized(
  authorization: string | null,
  secret: string | undefined,
): boolean {
  const expectedSecret = secret?.trim() ?? "";
  if (!expectedSecret) return false;
  const header = authorization ?? "";
  const expected = `Bearer ${expectedSecret}`;
  return (
    header.length === expected.length &&
    timingSafeEqual(Buffer.from(header), Buffer.from(expected))
  );
}
