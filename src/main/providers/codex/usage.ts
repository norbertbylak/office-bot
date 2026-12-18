import type { LimitWindow } from "#shared/chat/providers";
import { limitWindow } from "../discovery";
import { fields } from "../cli/provider-process";
import type { codexRpc } from "./rpc";

type Snapshot = Record<string, unknown>;
type Listener = (windows: LimitWindow[]) => void;
const listeners = new Set<Listener>();

export function onCodexUsage(listener: Listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function windows(snapshot: Snapshot) {
  return [snapshot.primary, snapshot.secondary].flatMap((value) => {
    const row = fields(value);
    if (row.windowDurationMins !== 300 && row.windowDurationMins !== 10080)
      return [];
    return limitWindow(
      row.windowDurationMins === 300 ? "fiveHours" : "week",
      row.usedPercent,
      row.resetsAt,
    );
  });
}

function usageSnapshot(response: Snapshot) {
  return fields(
    fields(response.rateLimitsByLimitId).codex ?? response.rateLimits,
  );
}

export function publishUsage(snapshot: Snapshot) {
  if (snapshot.limitId && snapshot.limitId !== "codex") return;
  const update = windows(snapshot);
  if (update.length) for (const listener of listeners) listener(update);
}

export function accountWindows(response: Snapshot) {
  return windows(usageSnapshot(response));
}

// HTTP 429 can mean transient throttling. Check the actual account before
// telling the user their subscription is exhausted. Never retry the turn here.
export async function exhausted(
  request: ReturnType<typeof codexRpc>["request"],
) {
  const response = await request("account/rateLimits/read", {}, 3000).catch(
    () => undefined,
  );
  if (!response) return false;
  const snapshot = usageSnapshot(response);
  publishUsage(snapshot);
  return (
    Boolean(snapshot.rateLimitReachedType) ||
    [snapshot.primary, snapshot.secondary].some((value) => {
      const { usedPercent, resetsAt } = fields(value);
      return (
        typeof usedPercent === "number" &&
        usedPercent >= 100 &&
        (typeof resetsAt !== "number" || resetsAt * 1000 > Date.now())
      );
    })
  );
}
