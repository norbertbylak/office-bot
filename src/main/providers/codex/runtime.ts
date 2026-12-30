import { usesProviderTools } from "../../workspace/agent-workspace";
import { ProviderFailure, type ProviderTurn } from "../contract";
import { fields, openStream } from "../cli/provider-process";
import { SessionInput } from "../cli/session-input";
import { RuntimePool } from "../cli/runtime-pool";
import { codexPermissions } from "./permissions";
import { codexRpc, UnresponsiveServer } from "./rpc";
import { attachThread, runTurn } from "./session";
import { groupNewThread } from "./sidebar";
import { exhausted, publishUsage } from "./usage";

// A process owns one filesystem policy. A thread can move to a new process
// when its attachments, project or launch settings change.
const owners = new Map<string, CodexServer>();

class CodexServer {
  readonly rpc: ReturnType<typeof codexRpc>;
  private readonly ready: Promise<void>;
  private retiring = false;
  private readonly threads = new Map<string, SessionInput>();
  private readonly active = new Set<string>();

  constructor(file: string, directory: string, args: string[]) {
    const stream = openStream(file, args, directory);
    this.rpc = codexRpc(stream, ({ method, params }) => {
      const { threadId, rateLimits, item } = fields(params);
      if (method === "account/rateLimits/updated")
        publishUsage(fields(rateLimits));
      if (
        typeof threadId === "string" &&
        (method === "thread/compacted" ||
          fields(item).type === "contextCompaction")
      )
        this.threads.get(threadId)?.reset();
      if (method === "thread/closed" && typeof threadId === "string")
        this.forget(threadId);
    });
    this.ready = this.rpc.initialize().catch((error: unknown) => {
      this.close();
      throw error;
    });
  }

  get closed() {
    return this.rpc.closed;
  }

  close() {
    for (const id of this.threads.keys()) this.forget(id);
    this.rpc.close();
  }

  private retire() {
    this.retiring = true;
    if (!this.active.size) this.close();
  }

  private forget(id: string) {
    this.threads.delete(id);
    if (owners.get(id) === this) owners.delete(id);
  }

  private async unload(id: string) {
    if (this.active.has(id)) throw new Error("Codex thread in use");
    this.forget(id);
    await this.rpc
      .request("thread/unsubscribe", { threadId: id }, 3000)
      .catch(() => undefined);
  }

  private async attach(turn: ProviderTurn) {
    const id = turn.sessionId;
    if (id && this.threads.has(id)) return { id, ephemeral: false };
    if (id) await owners.get(id)?.unload(id);
    turn.signal.throwIfAborted();
    return attachThread(this.rpc, turn);
  }

  async send(turn: ProviderTurn) {
    await this.ready;
    if (this.retiring) throw new Error("Codex is restarting");
    turn.signal.throwIfAborted();
    const { id, ephemeral } = await this.attach(turn).catch(
      (error: unknown) => {
        if (error instanceof UnresponsiveServer) this.retire();
        throw error;
      },
    );
    if (this.active.has(id)) throw new Error("Codex thread in use");
    this.active.add(id);
    const input = this.threads.get(id) ?? new SessionInput();
    try {
      // Capture durable IDs before cancellation or a failed first turn.
      if (!ephemeral) {
        owners.set(id, this);
        this.threads.delete(id);
        this.threads.set(id, input);
        if (!turn.sessionId) turn.onNewThread?.(id);
      }
      turn.signal.throwIfAborted();
      if (!ephemeral) turn.bind(id);
      turn.activity({
        kind: turn.sessionId ? "resume" : "session",
        detail: "",
      });
      const result = turn.response.parse(
        await runTurn(this.rpc, input.prepare(turn), id),
      );
      if (!ephemeral && !turn.sessionId && !turn.onNewThread)
        await groupNewThread(this.rpc.request, id);
      return result;
    } catch (error) {
      input.reset();
      // The server might still be working on an unacknowledged request.
      // Let unrelated turns finish, then discard the transport.
      if (error instanceof UnresponsiveServer) this.retire();
      throw error;
    } finally {
      this.active.delete(id);
      if (ephemeral) await this.unload(id);
      if (this.retiring && !this.active.size) this.close();
      if (this.threads.size > 8) {
        const idle = [...this.threads.keys()].find(
          (key) => !this.active.has(key),
        );
        if (idle) void this.unload(idle);
      }
    }
  }
}

const codexServers = new RuntimePool<CodexServer>(30 * 60_000);

export function shutdownCodex() {
  codexServers.shutdown();
}

export function codexSession(file: string, turn: ProviderTurn) {
  const { workspace, signal } = turn;
  signal.throwIfAborted();
  const args = [
    "app-server",
    "--listen",
    "stdio://",
    ...codexPermissions(workspace, file),
    "-c",
    "features.hooks=false",
    ...(usesProviderTools(workspace)
      ? []
      : ["-c", "features.plugins=false", "-c", "features.apps=false"]),
    "-c",
    'forced_login_method="chatgpt"',
    "-c",
    'model_provider="openai"',
  ];
  const key = JSON.stringify([file, workspace.directory, args, turn.model]);
  return codexServers.use(
    key,
    () => new CodexServer(file, workspace.directory, args),
    async (server) => {
      try {
        return await server.send(turn);
      } catch (error) {
        if (
          error instanceof ProviderFailure &&
          error.status === "throttled" &&
          !signal.aborted &&
          (await exhausted(server.rpc.request))
        )
          throw new ProviderFailure("limit");
        throw error;
      }
    },
  );
}
