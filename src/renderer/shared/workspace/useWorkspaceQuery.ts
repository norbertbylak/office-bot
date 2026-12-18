import { useMemo, useSyncExternalStore } from "react";
import type { WorkspaceTopic } from "#shared/workspace/bridge";

interface Snapshot<T> {
  data?: T;
  failed: boolean;
}

// One IPC read at a time per subscription. A burst of activity invalidates
// the in-flight response and asks for a single fresh snapshot.
export function workspaceQuery<T>(
  topic: WorkspaceTopic,
  read: () => Promise<T>,
) {
  let snapshot: Snapshot<T> = { failed: false };
  let refresh: (() => void) | undefined;
  return {
    refresh: () => refresh?.(),
    read: () => snapshot,
    subscribe: (notify: () => void) => {
      let active = true;
      let pending = false;
      let dirty = false;

      async function load() {
        pending = true;
        dirty = false;
        let next: Snapshot<T>;
        try {
          next = { data: await read(), failed: false };
        } catch {
          next = { ...snapshot, failed: true };
        }
        pending = false;
        if (!active) return;
        if (dirty) {
          void load();
          return;
        }
        snapshot = next;
        notify();
      }

      refresh = () => {
        if (pending) dirty = true;
        else void load();
      };
      const unsubscribe = window.officeBot.onChange(topic, refresh);
      void load();
      return () => {
        refresh = undefined;
        active = false;
        unsubscribe();
      };
    },
  };
}

export function useWorkspaceQuery<T>(
  topic: WorkspaceTopic,
  read: () => Promise<T>,
) {
  const store = useMemo(() => workspaceQuery(topic, read), [topic, read]);
  const snapshot = useSyncExternalStore(store.subscribe, store.read);
  return { ...snapshot, refresh: store.refresh };
}
