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
import { RemoteError, type Event } from "@office-bot/shared";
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
      setStatus("offline");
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
              (topic === "management" &&
                event.topics.some((t) =>
                  [
                    "board",
                    "team",
                    "requests",
                    "progress",
                    "memory",
                    "history",
                  ].includes(t),
                )) ||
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
        true,
      ),
    [load, subscribe, topic],
  );
  const snapshot = useSyncExternalStore(store.subscribe, store.read);
  return {
    data: snapshot.data,
    ready:
      !!snapshot.data &&
      live.status === "online" &&
      !snapshot.stale &&
      !snapshot.failed,
    error:
      snapshot.failed &&
      !(
        live.status !== "online" &&
        snapshot.error instanceof RemoteError &&
        snapshot.error.reason === "offline"
      )
        ? explain(snapshot.error)
        : "",
  };
}
