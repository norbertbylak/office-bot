import {
  useCallback,
  useEffect,
  useRef,
  useMemo,
  useSyncExternalStore,
  useState,
} from "react";
import { AppState } from "react-native";
import {
  liveQuery,
  OfficeClient,
  type ConnectionState,
} from "@office-bot/client";
import { type Event } from "@office-bot/shared";
import { explain } from "./strings";

export function useConnection(client: OfficeClient) {
  const [status, setStatus] = useState<ConnectionState>("connecting");

  const [probe, setProbe] = useState(0);
  const listeners = useRef(new Set<(event?: Event) => void>());
  const subscribe = useCallback((listener: (event?: Event) => void) => {
    const current = listeners.current;
    current.add(listener);

    return () => {
      current.delete(listener);
    };
  }, []);
  const refresh = useCallback((event?: Event) => {
    if (event?.topics.includes("probe")) {
      setProbe((n) => n + 1);
      return;
    }
    for (const listener of listeners.current) listener(event);
  }, []);
  useEffect(() => {
    let close = client.subscribe(refresh, setStatus);
    const subscription = AppState.addEventListener("change", (state) => {
      close();
      if (state === "active") close = client.subscribe(refresh, setStatus);
    });
    return () => {
      close();
      subscription.remove();
    };
  }, [client, refresh]);

  return { probe, status, refresh, subscribe };
}

export type Live = ReturnType<typeof useConnection>;

export function useLive<T>(load: () => Promise<T>, live: Live, topic: string) {
  const { subscribe } = live;
  const store = useMemo(
    () =>
      liveQuery(
        (reload) => {
          function refresh(event?: Event) {
            if (
              !event ||
              event.topics.includes(topic) ||
              (topic === "summary" &&
                event.topics.some((t) =>
                  ["team", "requests", "history"].includes(t),
                ))
            )
              reload();
          }

          return subscribe(refresh);
        },
        load,
        topic,
      ),
    [load, subscribe, topic],
  );
  const snapshot = useSyncExternalStore(store.subscribe, store.read);
  return {
    data: snapshot.data,
    error: snapshot.failed ? explain(snapshot.error) : "",
  };
}
