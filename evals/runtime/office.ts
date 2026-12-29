import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdirSync, readdirSync } from "node:fs";
import { join } from "node:path";
import type { Provider } from "#shared/chat/providers";
import type { Agent } from "#shared/office/team";
import type { Ticket, TicketReply } from "#shared/work/tickets";
import { privateSpace, type AccessDecision } from "#shared/workspace/locations";
import { ChatService } from "../../src/main/chat/chat-service";
import { WorkspaceStore } from "../../src/main/db/workspace-store";
import type { ChatProvider } from "../../src/main/providers/contract";
import {
  listSharedFiles,
  previewSharedFile,
} from "../../src/main/workspace/shared-files";
import { Dispatcher } from "../../src/main/work/dispatcher";

const roster = [
  { id: "mira", name: "Mira", role: "manager", jobTitle: "Office Manager" },
  { id: "pm", name: "Alex", jobTitle: "Project Manager" },
  { id: "dev", name: "Juan", jobTitle: "Software Developer" },
] as const satisfies readonly Agent[];

type AgentId = (typeof roster)[number]["id"];

export class ExecutionError extends Error {}

function tokenCounts() {
  return { modelCalls: 0, uncached: 0, cached: 0, output: 0 };
}

export class EvalOffice {
  private chat: ChatService;
  private dispatcher: Dispatcher;
  private onIdle?: () => void;
  private timedOut = false;
  readonly checkpoints: {
    action: string;
    tickets: string[];
    runs: string[];
  }[] = [];
  readonly peerTurns: {
    directory: string;
    readOnly: boolean;
    prompt: string;
  }[] = [];
  decision: AccessDecision = "deny";
  calls = 0;
  promptBytes = 0;
  schemaBytes = 0;
  readonly tokens = {
    measuredCalls: 0,
    first: tokenCounts(),
    continuation: tokenCounts(),
  };
  interventions = 0;
  consultations = 0;

  constructor(
    private readonly root: string,
    readonly provider: Provider,
    private readonly send: ChatProvider["sendMessage"],
    private readonly signal: AbortSignal,
    solo = false,
  ) {
    this.chat = this.connect();
    this.dispatcher = this.queue();
    const initial = solo ? roster.slice(0, 1) : roster;
    this.store.open({
      teams: ["office"],
      assignments: initial.map((agent, slot) => ({
        agent: { ...agent, provider },
        teamId: "office",
        bay: 0,
        slot,
        avatarIndex: slot,
      })),
    });
    // Evals operate exclusively on disposable files even when product defaults are unrestricted.
    this.store.access.change({
      kind: "execution",
      capability: "fullAccess",
      enabled: false,
    });
    for (const { id } of initial) this.newProject(id, id);
  }

  private connect() {
    const store = new WorkspaceStore(
      join(this.root, "office.db"),
      this.provider,
    );
    return new ChatService(
      store,
      this.root,
      (...topics) => {
        if (topics.includes("requests"))
          for (const request of this.chat.requests.list()) {
            this.interventions++;
            this.record("Access · " + this.decision);
            this.chat.requests.decide(request.id, this.decision);
          }
        if (!this.chat.hasActiveRuns) this.onIdle?.();
      },
      () => ({
        sendMessage: (turn) => {
          if (turn.workspace.fullAccess) throw new Error("Full access in eval");
          this.calls++;
          if (turn.workspace.consultation) {
            this.consultations++;
            this.peerTurns.push({
              directory: turn.workspace.directory,
              readOnly: !!turn.workspace.readOnly,
              prompt: turn.prompt,
            });
          }
          let measured = false;
          return this.send({
            ...turn,
            onInput: (bytes) => {
              this.promptBytes += bytes;
              this.schemaBytes += Buffer.byteLength(
                JSON.stringify(turn.response.schema),
              );
            },
            onTokens: ({ uncached, cached, output }) => {
              const counts =
                turn.sessionId || measured
                  ? this.tokens.continuation
                  : this.tokens.first;
              if (!measured) this.tokens.measuredCalls++;
              measured = true;
              counts.modelCalls++;
              counts.uncached += uncached;
              counts.cached += cached;
              counts.output += output;
            },
          }).finally(() => {
            if (turn.signal.aborted && !this.signal.aborted)
              this.timedOut = true;
          });
        },
      }),
    );
  }

  private queue() {
    // No background timers or GitHub requests. Each tick is a grading boundary.
    return new Dispatcher(
      this.chat,
      () => {},
      () => Promise.resolve("review"),
    );
  }

  async sharedPaths() {
    const { files } = await listSharedFiles(this.root);
    return files.map((file) => file.path);
  }

  async sharedDocument(path: string) {
    assert(
      (await this.sharedPaths()).includes(path),
      "Missing in Files: " + path,
    );
    const preview = await previewSharedFile(this.root, path);
    assert(preview.kind === "markdown", "Expected Markdown: " + path);
    return preview.content;
  }

  get store() {
    return this.chat.store;
  }

  get work() {
    return this.store.work;
  }

  address(agentId: string) {
    return {
      agentId,
      project:
        this.store.locations().selected[agentId] ?? privateSpace(agentId),
    };
  }

  newProject(agent: AgentId, name: string) {
    const directory = join(this.root, name);
    mkdirSync(directory);
    this.store.addProject(this.address(agent), directory);
  }

  files(agent: AgentId) {
    const { project } = this.address(agent);
    // Claude Code can leave a .cc-writes marker even on read-only turns.
    return readdirSync(project, { withFileTypes: true })
      .filter((entry) => {
        if (entry.name !== ".claude" || !entry.isDirectory()) return true;
        return readdirSync(join(project, entry.name)).some(
          (name) => name !== ".cc-writes",
        );
      })
      .map((entry) => entry.name);
  }

  request(agent: string, text: string, thread?: string) {
    const address = this.address(agent);
    return {
      ...address,
      project: thread
        ? this.store.chat(address, thread).project
        : address.project,
      text,
      id: randomUUID(),
      thread: thread ?? this.store.newChat(address),
    };
  }

  async message(agent: string, text: string, thread?: string) {
    const request = this.request(agent, text, thread);
    await this.step("Chat · " + agent, () => this.chat.sendMessage(request));
    return request;
  }

  tick(action: string, now = Date.now()) {
    return this.step(action, () => this.dispatcher.tick(now));
  }

  answer(ticket: Ticket, reply: TicketReply) {
    this.work.change({ type: "answerTicket", current: ticket, reply });
    this.interventions++;
    this.record("Human · " + (reply.choice ?? reply.comment));
  }

  private record(action: string) {
    this.checkpoints.push({
      action,
      tickets: this.work
        .board()
        .tickets.map(
          (t) => `TASK-${t.id} · ${t.agentId ?? "user"} · ${t.status}`,
        ),
      runs: this.work.runs.list().map((run) => `#${run.id} · ${run.status}`),
    });
  }

  private async step(action: string, start: () => void) {
    this.signal.throwIfAborted();
    start();
    if (this.chat.hasActiveRuns) {
      const stop = () => this.chat.shutdown();
      this.signal.addEventListener("abort", stop, { once: true });
      await new Promise<void>((resolve) => {
        this.onIdle = resolve;
        if (this.signal.aborted) stop();
      });
      this.signal.removeEventListener("abort", stop);
      delete this.onIdle;
    }
    this.record(action);
    this.signal.throwIfAborted();
    const failure = this.store.db
      .prepare(
        "SELECT status FROM turns WHERE status NOT IN ('complete','denied') ORDER BY rowid LIMIT 1",
      )
      .get();
    if (failure)
      throw new ExecutionError(
        this.timedOut ? "timeout" : String(failure.status),
      );
  }

  restart() {
    assert(!this.chat.hasActiveRuns);
    this.store.db.close();
    this.chat = this.connect();
    this.dispatcher = this.queue();
    this.record("Restart");
  }

  close() {
    this.dispatcher.shutdown();
    this.store.db.close();
  }
}
