interface Snapshot<T> {
  data?: T;
  failed: boolean;
  error?: unknown;
}

// One read at a time per subscription. A burst of activity invalidates
// the in-flight response and asks for a single fresh snapshot.
export function liveQuery<T>(
  listen: (refresh: () => void) => () => void,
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
        } catch (error) {
          next = { ...snapshot, failed: true, error };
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
