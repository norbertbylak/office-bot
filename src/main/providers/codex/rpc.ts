import { PendingApprovals } from "../cli/pending-approvals";
import { EventEmitter, on } from "node:events";
import { fields, failure, type openStream } from "../cli/provider-process";
import { SessionUnavailable, ProviderFailure } from "../contract";
import { codexFailure } from "./failure";

export class UnresponsiveServer extends ProviderFailure {
  constructor(method: string) {
    super("timeout");
    this.message = method;
  }
}

type Frame = Record<string, unknown>;
interface Pending {
  method: string;
  resolve: (value: Frame) => void;
  reject: (error: unknown) => void;
}

function rejection(method: string, error: unknown) {
  if (method === "thread/resume") {
    const message = String(fields(error).message);
    // A previous process may still own the thread after a permission change.
    // Only resume rejection can safely fall back to the local conversation.
    if (
      /thread not found:|no rollout found|missing source rollout|already has an active writer/i.test(
        message,
      )
    )
      return new SessionUnavailable();
  }
  return codexFailure(error);
}

// One reader owns stdout. RPC acknowledgements can cross, and notifications
// can precede their turn/start acknowledgement.
export function codexRpc(
  stream: ReturnType<typeof openStream>,
  notify?: (event: Frame) => void,
) {
  const pending = new Map<number, Pending>();
  const events = new EventEmitter();
  const disconnected = new AbortController();
  let sequence = 0;

  function close(reason?: unknown) {
    if (disconnected.signal.aborted) return;
    const error =
      reason instanceof ProviderFailure
        ? reason
        : failure(
            reason instanceof Error ? reason.message : "",
            "connectionLost",
          );
    disconnected.abort(error);
    for (const call of pending.values()) call.reject(error);
    pending.clear();
    stream.close();
  }

  async function pump() {
    while (!disconnected.signal.aborted) {
      const event = await stream.next();
      if (event.method && event.id !== undefined) {
        const { threadId } = fields(event.params);
        if (
          typeof threadId !== "string" ||
          !events.emit("thread:" + threadId, event)
        )
          respond(event.id, undefined);
      } else if (typeof event.id === "number") {
        const call = pending.get(event.id);
        if (!call) continue;
        pending.delete(event.id);
        if (event.error) call.reject(rejection(call.method, event.error));
        else call.resolve(fields(event.result));
      } else {
        notify?.(event);
        const { threadId } = fields(event.params);
        if (typeof threadId === "string")
          events.emit("thread:" + threadId, event);
      }
    }
  }
  void pump().catch(close);

  async function request(
    method: string,
    params: Frame = {},
    timeoutMs = 30_000,
    stop?: AbortSignal,
  ) {
    disconnected.signal.throwIfAborted();
    stop?.throwIfAborted();
    const id = ++sequence;
    const expire = () =>
      pending.get(id)?.reject(new UnresponsiveServer(method));
    let timeout = setTimeout(expire, timeoutMs).unref();
    // Give a late turn/start reply a short grace period for a targeted interrupt.
    const shorten = () => {
      clearTimeout(timeout);
      timeout = setTimeout(expire, 2000).unref();
    };
    stop?.addEventListener("abort", shorten, { once: true });
    try {
      return await new Promise<Frame>((resolve, reject) => {
        pending.set(id, { method, resolve, reject });
        stream.write({ id, method, params });
      });
    } finally {
      clearTimeout(timeout);
      stop?.removeEventListener("abort", shorten);
      pending.delete(id);
    }
  }

  function respond(id: unknown, result: Frame | undefined) {
    if (disconnected.signal.aborted) return;
    if (result) stream.write({ id, result });
    else
      stream.write({
        id,
        error: { code: -32601, message: "Unsupported client request" },
      });
  }

  function subscribe(threadId: string, stop: AbortSignal) {
    const signal = AbortSignal.any([stop, disconnected.signal]);
    const approvals = new PendingApprovals(signal);
    const frames = on(events, "thread:" + threadId, { signal });
    return {
      respond,
      handle(
        event: Frame,
        answer: (signal: AbortSignal) => Promise<Frame | undefined>,
      ) {
        const { id } = event;
        void approvals
          .handle(id, answer, (result) => respond(id, result))
          .catch(close);
      },
      receive: async () => {
        signal.throwIfAborted();
        const { value } = await frames.next().catch((error: unknown) => {
          signal.throwIfAborted();
          throw error;
        });
        signal.throwIfAborted();
        const event = fields(value?.[0]);
        if (event.method === "serverRequest/resolved")
          approvals.cancel(fields(event.params).requestId);
        return event;
      },
      dispose: () => {
        approvals.close();
        return frames.return?.();
      },
    };
  }

  async function initialize() {
    await request("initialize", {
      clientInfo: { name: "office-bot", version: "0.1.0" },
      capabilities: { experimentalApi: true },
    });
    stream.write({ method: "initialized" });
  }
  return { request, initialize, subscribe, close, closed: stream.closed };
}
