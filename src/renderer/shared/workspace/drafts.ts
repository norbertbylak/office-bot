import {
  createContext,
  useContext,
  useState,
  useSyncExternalStore,
} from "react";
import type { DraftKey, Drafts } from "#shared/workspace/drafts";

// One cache per open workspace. A change from Files is visible in the composer
// immediately, even when switching from Team mounts the composer afterwards.
export function createDraftStore(initial: Drafts, onError: () => void) {
  const values = new Map<string, Drafts[DraftKey]>(Object.entries(initial));
  const listeners = new Set<() => void>();
  return {
    subscribe(this: void, notify: () => void) {
      listeners.add(notify);
      return () => listeners.delete(notify);
    },
    read<K extends DraftKey>(key: K) {
      return values.get(key) as Drafts[K] | undefined;
    },
    write<K extends DraftKey>(key: K, value: Drafts[K] | null) {
      if (value === null) values.delete(key);
      else values.set(key, value);
      void window.officeBot.saveDraft(key, value).catch(onError);
      for (const notify of listeners) notify();
    },
  };
}

export const DraftContext = createContext<ReturnType<
  typeof createDraftStore
> | null>(null);

export function useDraftStore() {
  const store = useContext(DraftContext);
  if (!store) throw new Error("Missing workspace draft store");
  return store;
}

export function useDraft<K extends DraftKey>(key: K, initial: () => Drafts[K]) {
  const store = useDraftStore();
  const [fallback] = useState(initial);
  const saved = useSyncExternalStore(store.subscribe, () => store.read(key));
  function discard() {
    // A delayed submit must not clear edits made after reopening the form.
    if (store.read(key) === saved) store.write(key, null);
  }
  function change(next: Drafts[K]) {
    store.write(key, next);
  }
  return {
    value: saved ?? fallback,
    change,
    discard,
    dirty: saved !== undefined,
  };
}
