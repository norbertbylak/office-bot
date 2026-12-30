import { mkdirSync, realpathSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { join } from "node:path";
import type { Provider } from "#shared/chat/providers";
import { sharedDirectory } from "./shared-files";
import { privateAgentPath } from "./agent-workspace";
import { discardAfterCommit, workspaceFiles } from "./removal";
import { createOffice } from "#shared/office/team";
import { readDrafts } from "../db/drafts";
import type { NotifyWorkspace, Workspace } from "#shared/workspace/bridge";
import type { WorkspaceChange } from "#shared/workspace/directory";
import { ChatService } from "../chat/chat-service";
import { WorkspaceStore } from "../db/workspace-store";
import { Dispatcher } from "../work/dispatcher";
import type { WorkspaceDirectory } from "./directory";

function createRuntime(
  dataDir: string,
  provider: Provider,
  directory: WorkspaceDirectory,
  workspaceId: string,
  restricted: boolean,
  changed: NotifyWorkspace,
) {
  mkdirSync(dataDir, { recursive: true, mode: 0o700 });
  if (realpathSync(dataDir) !== dataDir)
    throw new Error("Unexpected workspace path");
  sharedDirectory(dataDir);
  const store = new WorkspaceStore(join(dataDir, "workspace.sqlite"), provider);
  try {
    const first =
      restricted &&
      !store.db.prepare("SELECT 1 FROM settings WHERE key='office'").get();
    store.open(createOffice());
    if (first) {
      store.access.change({
        kind: "execution",
        capability: "fullAccess",
        enabled: false,
      });
      store.access.change({
        kind: "execution",
        capability: "automatic",
        enabled: false,
      });
    }
    const service = new ChatService(store, dataDir, changed, undefined, () => {
      const data = directory.read();
      return {
        ...data,
        current:
          data.entries.find((entry) => entry.id === workspaceId) ??
          data.current,
      };
    });
    const dispatcher = new Dispatcher(service, () =>
      changed("board", "progress"),
    );
    return { store, service, dispatcher, changed, dataDir, pending: 0 };
  } catch (error) {
    store.db.close();
    throw error;
  }
}

export type WorkspaceRuntime = ReturnType<typeof createRuntime>;

export function removeAgent(
  { store, changed, dataDir, pending, service }: WorkspaceRuntime,
  id: string,
) {
  if (
    pending ||
    service.requests.list().some((request) => request.targetId === id)
  )
    return "busy" as const;
  const removal = store.prepareRemoval(id);
  if (typeof removal === "string") return removal;
  const root = realpathSync(dataDir);
  const files = removal.attachments.map((file) => {
    if (!/^[a-f0-9-]{36}$/.test(file)) throw new Error("Invalid attachment");
    return join(root, "attachments", file);
  });
  discardAfterCommit(
    root,
    [privateAgentPath(root, id), ...files],
    removal.commit,
  );
  changed("board", "memory", "activity", "history", "progress");
  return { office: store.office(), locations: store.locations() };
}

export class WorkspaceHost {
  private readonly runtimes = new Map<string, WorkspaceRuntime>();
  private active: string;
  private readonly owner: DatabaseSync;
  private readonly listeners = new Set<
    (id: string, ...topics: Parameters<NotifyWorkspace>) => void
  >();

  constructor(
    readonly directory: WorkspaceDirectory,
    private readonly provider: Provider,
    private readonly notify: NotifyWorkspace,
    private readonly restricted = false,
  ) {
    this.active = this.directory.read().current.id;
    // The lock is released by SQLite even on a crash. Acquire before recovering running turns.
    this.owner = new DatabaseSync(join(directory.root, "runtime-lock.sqlite"));
    try {
      this.owner.exec("BEGIN EXCLUSIVE");
    } catch {
      this.owner.close();
      throw new Error("Office data already in use");
    }
  }

  private prepare(id: string) {
    if (this.runtimes.has(id)) return;
    // Only catalogue IDs become paths. The original office keeps its database and files.
    const root = realpathSync(this.directory.root);
    const dir = id === "home" ? root : join(root, "workspaces", id);
    this.runtimes.set(
      id,
      createRuntime(
        dir,
        this.provider,
        this.directory,
        id,
        this.restricted,
        (...topics) => {
          for (const listener of this.listeners) listener(id, ...topics);
          if (id === this.active) this.notify(...topics);
        },
      ),
    );
  }

  open(): Workspace {
    const directory = this.directory.read();
    this.prepare(this.active);
    for (const entry of directory.entries) {
      try {
        this.prepare(entry.id);
        this.runtime(entry.id).dispatcher.start();
      } catch (error) {
        if (entry.id === this.active) throw error;
        console.error("Could not resume background workspace", entry.id, error);
      }
    }
    return this.snapshot(directory);
  }

  // First-run settings need the current store before any dispatcher starts.
  snapshot(directory = this.directory.read()): Workspace {
    this.prepare(this.active);
    const { store } = this.runtime(this.active);
    return {
      directory,
      drafts: readDrafts(store.db),
      office: store.office(),
      locations: store.locations(),
    };
  }

  subscribe(
    listener: (id: string, ...topics: Parameters<NotifyWorkspace>) => void,
  ) {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  create(name: string) {
    const { current } = this.directory.change(
      { type: "create", name },
      (id) => this.prepare(id),
      false,
    );
    this.runtime(current.id).dispatcher.start();
    return current;
  }

  runtime(id: string) {
    const runtime = this.runtimes.get(id);
    if (!runtime) throw new Error("Unknown workspace");
    return runtime;
  }

  current(id: string) {
    if (id !== this.active) throw new Error("Stale workspace");
    return this.runtime(id);
  }

  change(id: string, command: WorkspaceChange) {
    this.current(id);
    const result = this.directory.change(command, (next) => this.prepare(next));
    if (result.current.id !== this.active) {
      this.active = result.current.id;
      this.runtime(this.active).dispatcher.start();
    }
    return result;
  }

  remove(id: string): "busy" | "removed" {
    const runtime = this.current(id);
    if (
      runtime.pending ||
      runtime.service.hasActiveRuns ||
      runtime.store.busyAgents().size
    )
      return "busy";
    const { root } = this.directory;
    const paths = workspaceFiles(root, id);
    runtime.dispatcher.shutdown();
    runtime.store.db.close();
    this.runtimes.delete(id);
    try {
      const result = discardAfterCommit(root, paths, () =>
        this.directory.removeCurrent(id, (next) => this.prepare(next)),
      );
      this.active = result.current.id;
    } finally {
      this.prepare(this.active);
      this.runtime(this.active).dispatcher.start();
    }
    return "removed";
  }

  get hasActiveRuns() {
    return [...this.runtimes.values()].some(
      ({ service }) => service.hasActiveRuns,
    );
  }

  shutdown() {
    for (const { dispatcher, service } of this.runtimes.values()) {
      dispatcher.shutdown();
      service.shutdown();
    }
    this.listeners.clear();
    if (this.owner.isOpen) this.owner.close();
  }
}
