import { useMemo, useSyncExternalStore } from "react";
import type { WorkspaceTopic } from "#shared/workspace/bridge";

import { liveQuery } from "@office-bot/client";
export function workspaceQuery<T>(
  topic: WorkspaceTopic,
  read: () => Promise<T>,
) {
  return liveQuery(
    (refresh) => window.officeBot.onChange(topic, refresh),
    read,
    topic,
  );
}
export function useWorkspaceQuery<T>(
  topic: WorkspaceTopic,
  read: () => Promise<T>,
) {
  const store = useMemo(() => workspaceQuery(topic, read), [topic, read]);
  const snapshot = useSyncExternalStore(store.subscribe, store.read);
  return { ...snapshot, refresh: store.refresh };
}
