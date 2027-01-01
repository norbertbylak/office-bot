import { requireNativeModule, NativeModule } from "expo";
import type { PinnedTransport } from "@office-bot/client";

type StreamEvent = { id: string } & ({ data: string } | { code: number });

declare class OfficeLan extends NativeModule<{
  stream: (event: StreamEvent) => void;
}> {
  post(
    url: string,
    pin: string,
    body: string,
    token: string | null,
  ): Promise<{ ok: boolean; body: string }>;
  open(id: string, url: string, pin: string, token: string): void;
  close(id: string): void;
}

let nextStream = 0;

export const pinned: PinnedTransport = (pin) => {
  const native = requireNativeModule<OfficeLan>("OfficeLan");
  return {
    async post(url, body, token) {
      const result = await native.post(url, pin, body, token ?? null);
      return { ok: result.ok, data: JSON.parse(result.body) as unknown };
    },
    events(url, token, message, closed) {
      const id = String(++nextStream);
      const listener = native.addListener("stream", (event) => {
        if (event.id !== id) return;
        if ("data" in event) message(event.data);
        else closed(event.code);
      });
      try {
        native.open(id, url, pin, token);
      } catch {
        queueMicrotask(() => closed(1006));
      }
      return () => {
        listener.remove();
        native.close(id);
      };
    },
  };
};
