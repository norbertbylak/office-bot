interface Snapshot<T> {
  data?: T;
  failed: boolean;
  error?: unknown;
}

// Coalesce bursts into one follow-up read. A streaming reply can stay dirty
// for the entire turn, so only skip one consecutive chat update.
export function liveQuery<T>(
  listen: (refresh: () => void) => () => void,
  read: () => Promise<T>,
  topic: string,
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
      let skipped = false;

      async function load() {
        pending = true;
        dirty = false;
        let next: Snapshot<T>;
        try {
          next = { data: await read(), failed: false };
        } catch (error) {
          next = { ...snapshot, failed: true, error };
        }
        pending = false;
        if (!active) return;
        if (dirty) {
          const progress = skipped && topic.startsWith("chat:") && !next.failed;
          skipped = !progress;
          void load();
          if (!progress) return;
        } else skipped = false;
        snapshot = next;
        notify();
      }

      refresh = () => {
        if (pending) dirty = true;
        else void load();
      };
      const unsubscribe = listen(refresh);
      void load();
      return () => {
        refresh = undefined;
        active = false;
        unsubscribe();
      };
    },
  };
}
