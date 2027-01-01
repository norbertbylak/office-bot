import { RemoteError, type Session, type Invitation } from "@office-bot/shared";

export interface Transport {
  post(
    url: string,
    body: string,
    token?: string,
  ): Promise<{ ok: boolean; data: unknown }>;
  events(
    url: string,
    token: string,
    message: (data: string) => void,
    closed: (code: number) => void,
  ): () => void;
}

// A direct route must have a transport that verifies the QR certificate
// for both requests and live events. Never retry it with ordinary fetch.
export type PinnedTransport = (fingerprint: string) => Transport;

export function transport(
  route: Session | Invitation,
  pinned?: PinnedTransport,
) {
  if (!route.lan) return web;
  if (!pinned) throw new RemoteError("incompatible");
  return pinned(route.lan.fingerprint);
}

const web: Transport = {
  async post(url, body, token) {
    const abort = new AbortController();
    const timeout = setTimeout(() => abort.abort(), 20000);
    try {
      const response = await fetch(url, {
        method: "POST",
        redirect: "error",
        credentials: "omit",
        signal: abort.signal,
        headers: {
          "Content-Type": "application/json",
          ...(token && { Authorization: "Bearer " + token }),
        },
        body,
      });
      return { ok: response.ok, data: (await response.json()) as unknown };
    } finally {
      clearTimeout(timeout);
    }
  },
  events(url, token, message, closed) {
    const ws = new WebSocket(url);
    ws.onopen = () => ws.send(token);
    ws.onmessage = ({ data }) => {
      if (typeof data === "string") message(data);
    };
    ws.onerror = () => ws.close();
    ws.onclose = ({ code }) => closed(code);
    return () => ws.close();
  },
};
