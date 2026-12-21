import {
  app,
  BrowserWindow,
  nativeImage,
  dialog,
  ipcMain,
  shell,
  type IpcMainInvokeEvent,
} from "electron";
import { desktopStatus, computerServer } from "./computer-use";
import { join, sep } from "node:path";
import { stageTicketFiles } from "../db/ticket-files";
import { imageMediaType } from "./image-media-type";
import { realpath, rm } from "node:fs/promises";
import { officeManager } from "#shared/office/team";
import { defaultProvider, type Provider } from "#shared/chat/providers";
import {
  chatTopic,
  type NotifyWorkspace,
  type WorkspaceBridge,
} from "#shared/workspace/bridge";

import { reviewCommits } from "../review/commits";
import { ticketCheckout } from "./ticket-worktree";
import { saveDraft } from "../db/drafts";
import { officeActivity } from "../db/office-activity";
import { WorkspaceDirectory } from "./directory";
import { removeAgent, WorkspaceHost, type WorkspaceRuntime } from "./host";
import {
  filePreview,
  sharedDirectory,
  sharedFilePath,
  listSharedFiles,
  previewSharedFile,
  importSharedFiles,
} from "./shared-files";
import { importFiles } from "./chat-files";
import { onProviderUsage, shutdownProviders } from "../providers";
import { checkConnections, providerAccounts } from "../providers/accounts";

export function registerWorkspace(windowFor: () => BrowserWindow | null) {
  let host: WorkspaceHost | undefined;
  const directory = new WorkspaceDirectory(app.getPath("userData"));
  const loginController = new AbortController();
  const accounts = providerAccounts(loginController.signal);
  function workspaceHost() {
    if (!host) throw new Error("No workspace open");
    return host;
  }
  function activeWindow() {
    const window = windowFor();
    if (!window || window.isDestroyed()) throw new Error("Window unavailable");
    return window;
  }

  const changed: NotifyWorkspace = (...topics) => {
    const window = windowFor();
    if (!window || window.isDestroyed()) return;
    for (const topic of topics)
      window.webContents.send("workspace:changed:" + topic);
  };
  app.on("browser-window-focus", () => changed("desktop"));
  const stopUsage = onProviderUsage((provider, windows) => {
    const window = windowFor();
    if (window && !window.isDestroyed())
      window.webContents.send("workspace:provider-usage", provider, windows);
  });
  type Operations = Omit<WorkspaceBridge, "onChange" | "onProviderUsage">;
  function handle<K extends keyof Operations>(
    key: K,
    execute: (
      scope: string,
      ...args: Parameters<Operations[K]>
    ) => Awaited<ReturnType<Operations[K]>> | ReturnType<Operations[K]>,
  ) {
    ipcMain.handle(
      "workspace:" + key,
      (
        event: IpcMainInvokeEvent,
        scope: string,
        ...args: Parameters<Operations[K]>
      ) => {
        const window = windowFor();
        if (
          !window ||
          event.sender !== window.webContents ||
          event.senderFrame !== window.webContents.mainFrame
        )
          throw new Error("Unknown window");
        return execute(scope, ...args);
      },
    );
  }
  function scoped<K extends keyof Operations>(
    key: K,
    execute: (
      runtime: WorkspaceRuntime,
      ...args: Parameters<Operations[K]>
    ) => Awaited<ReturnType<Operations[K]>> | ReturnType<Operations[K]>,
  ) {
    handle(key, (id, ...args) => {
      const runtime = workspaceHost().current(id);
      const result = execute(runtime, ...args);
      if (result instanceof Promise) {
        runtime.pending++;
        void result.then(
          () => runtime.pending--,
          () => runtime.pending--,
        );
      }
      return result;
    });
  }
  handle("removeWorkspace", (scope, id) => {
    if (scope !== id) throw new Error("Stale workspace");
    const result = workspaceHost().remove(scope);
    if (result === "removed") activeWindow().webContents.reload();
    return result;
  });
  scoped("removeAgent", removeAgent);
  handle("connect", (_, provider) => accounts.signIn(provider));
  handle("changeWorkspace", (id, command) => {
    const next = workspaceHost().change(id, command);
    // Only the main process can navigate. A fresh document gets its own IPC scope.
    if (next.current.id !== id) activeWindow().webContents.reload();
    return next;
  });
  handle("openWebLink", async (_, value) => {
    const url = new URL(value);
    if (url.protocol !== "https:" && url.protocol !== "http:")
      throw new Error("Unsupported web link");
    await shell.openExternal(url.href);
  });
  let setupProviders: Provider[] = [];
  scoped("resetSetup", () => {
    setupProviders = [];
    directory.setupComplete = false;
  });
  handle("open", async (_, action) => {
    const firstRun = !directory.setupComplete;
    if (host && !firstRun) return { step: "open", workspace: host.open() };
    const result = await checkConnections(accounts, firstRun);
    if (result.connections) {
      const ready = result.connections
        .filter((row) => row.state === "ready")
        .map((row) => row.provider);
      const preferred = ready[0];
      if (!preferred || !firstRun || action !== "continue")
        return { step: "setup", firstRun, connections: result.connections };
      host ??= new WorkspaceHost(directory, preferred, changed, computerServer);
      setupProviders = ready;
      return {
        step: "configure",
        workspace: host.snapshot(),
        providers: setupProviders,
      };
    }
    host ??= new WorkspaceHost(
      directory,
      result.provider,
      changed,
      computerServer,
    );
    return { step: "open", workspace: host.open() };
  });
  scoped("finishSetup", ({ store }, provider) => {
    if (directory.setupComplete || !setupProviders.includes(provider))
      throw new Error("Stale setup");
    const manager = officeManager(store.office().assignments);
    store.change({ type: "selectProvider", agentId: manager.id, provider });
    const workspace = workspaceHost().open();
    directory.setupComplete = true;
    return workspace;
  });
  handle("providerInfo", (_, provider) => accounts.readInfo(provider));
  scoped("saveDraft", ({ store }, key, value) =>
    saveDraft(store.db, key, value),
  );
  scoped("office", ({ store }) => store.office());
  scoped("officeActivity", ({ store }) => officeActivity(store.db));
  scoped("progress", ({ store }) => store.progress.read());
  scoped("changeProgress", ({ store, changed }, command) => {
    store.progress.change(command);
    changed("progress");
  });
  scoped("workBoard", ({ store }) => store.work.board());
  scoped("changeWork", ({ dispatcher }, command) => dispatcher.change(command));
  scoped("changeOffice", ({ store }, command) => store.change(command));
  scoped("signIn", ({ store }, address) =>
    accounts.signIn(store.checkAddress(address).provider ?? defaultProvider),
  );
  scoped("desktopStatus", (_, open) => desktopStatus(open === true));
  scoped("accessRequests", ({ service }) => service.requests.list());
  scoped("decideAccess", ({ service }, id, decision) =>
    service.requests.decide(id, decision),
  );
  scoped("selectLocation", ({ store, changed }, address, location) => {
    const locations = store.selectLocation(address, location);
    changed(chatTopic(address.agentId), "history");
    return locations;
  });
  scoped("changeAccess", ({ store, changed }, command) => {
    const locations = store.access.change(command);
    for (const { agent } of store.office().assignments)
      changed(chatTopic(agent.id));
    return locations;
  });
  scoped("addProject", async ({ store, changed }, address, team, select) => {
    store.checkAddress(address);
    const result = await dialog.showOpenDialog(activeWindow(), {
      properties: ["openDirectory", "createDirectory"],
    });
    if (result.canceled || !result.filePaths[0]) return null;
    const project = await realpath(result.filePaths[0]);
    const root = await realpath(directory.root);
    if (
      project === root ||
      project.startsWith(root + sep) ||
      root.startsWith(project + sep)
    )
      throw new Error("Cannot share Office Bot data");
    const locations = store.addProject(address, project, team, select);
    if (select) changed(chatTopic(address.agentId), "history");
    return locations;
  });
  scoped("sharedFiles", ({ dataDir }) => listSharedFiles(dataDir));
  scoped("previewSharedFile", ({ dataDir }, path) =>
    previewSharedFile(dataDir, path),
  );
  scoped("showTicketFolder", async ({ store, dataDir }, id) => {
    const project = store.work.tickets.get(id).worktreeProject;
    if (!project || !store.locations().projects.includes(project))
      throw new Error("Missing project");
    const tree = await ticketCheckout(dataDir, project, id, false);
    if (!tree || (await shell.openPath(tree.directory)))
      throw new Error("Worktree unavailable");
  });
  scoped("showSharedFolder", async ({ dataDir }, path) => {
    if (path !== undefined) {
      shell.showItemInFolder(await sharedFilePath(dataDir, path));
      return;
    }
    const error = await shell.openPath(sharedDirectory(dataDir));
    if (error) throw new Error(error);
  });
  scoped("addSharedFiles", async ({ dataDir, changed }) => {
    const selection = await dialog.showOpenDialog(activeWindow(), {
      properties: ["openFile", "multiSelections"],
    });
    if (selection.canceled) return null;
    try {
      return await importSharedFiles(dataDir, selection.filePaths);
    } finally {
      changed("files");
    }
  });
  scoped("chooseTicketFiles", async ({ store }, key, draft) => {
    const selection = await dialog.showOpenDialog(activeWindow(), {
      properties: ["openFile", "multiSelections"],
    });
    return selection.canceled
      ? []
      : stageTicketFiles(store.db, key, draft, selection.filePaths);
  });
  scoped("previewTicketFile", ({ store }, ticket, file, thumbnail) => {
    const owner = typeof ticket === "number" ? "ticket" : "draft";
    const row = store.db
      .prepare(
        `SELECT name,content FROM ticket_files WHERE ${owner}=? AND id=?`,
      )
      .get(ticket, file);
    if (!row || !(row.content instanceof Uint8Array))
      throw new Error("Missing ticket file");
    const name = String(row.name);
    const bytes = Buffer.from(row.content);
    if (thumbnail && imageMediaType(name)) {
      const image = nativeImage.createFromBuffer(bytes);
      if (image.isEmpty()) return { kind: "unsupported" };
      const { width, height } = image.getSize();
      const resized = image.resize(
        width >= height
          ? { width: Math.min(width, 256) }
          : { height: Math.min(height, 256) },
      );
      return { kind: "image", content: resized.toDataURL() };
    }
    return filePreview(name, bytes);
  });
  scoped("chooseFiles", async ({ store, dataDir, changed }, address) => {
    store.checkAddress(address);
    store.conversations.checkThread(address);
    const selection = await dialog.showOpenDialog(activeWindow(), {
      properties: ["openFile", "multiSelections"],
    });
    if (selection.canceled || !selection.filePaths.length) return false;
    await importFiles(dataDir, selection.filePaths, (files) =>
      store.addDraftFiles(address, files),
    );
    changed(chatTopic(address.agentId), "history");
    return true;
  });
  scoped("removeFile", async ({ store, dataDir, changed }, address, id) => {
    if (!store.removeDraftFile(address, id))
      throw new Error("Unknown draft attachment");
    changed(chatTopic(address.agentId), "history");
    await rm(join(dataDir, "attachments", id), {
      recursive: true,
      force: true,
    });
  });
  scoped("review", async ({ store, dataDir }, address, turnId) => {
    const review = store.conversations.review(address, turnId);
    const window = store.conversations.reviewWindow(turnId);
    if (!window || !store.access.canUse(address)) return review;
    try {
      const { directory } = store.access.workspace(dataDir, address);
      const ticket = store.work.tickets.forWorkerThread(
        address.thread,
        address.project,
      );
      const tree =
        ticket &&
        (await ticketCheckout(dataDir, address.project, ticket.id, false));
      const commits = await reviewCommits(
        tree?.directory ?? directory,
        review,
        window.start,
        window.end,
      );
      return { ...review, commits };
    } catch {
      return review;
    }
  });
  scoped("history", ({ store }, ticket) => store.conversations.history(ticket));
  scoped("chat", ({ store }, agentId, thread) =>
    store.chat({ agentId, project: store.access.current(agentId) }, thread),
  );
  scoped("memories", ({ store }, address) => store.memories(address));
  scoped("newChat", ({ store }, address) => store.newChat(address));
  scoped("retryMessage", ({ service }, address, turnId, confirmed) =>
    service.retryMessage(address, turnId, confirmed),
  );
  scoped("sendMessage", ({ service }, request) => service.sendMessage(request));
  scoped("stop", ({ service }, address, id) => service.stop(address, id));
  scoped("updateMemory", ({ store, changed }, address, id, text) => {
    store.updateMemory(address, id, text);
    changed("memory");
  });
  app.on("before-quit", () => {
    loginController.abort();
    host?.shutdown();
    directory.close();
    stopUsage();
    shutdownProviders();
  });
  return {
    get hasActiveRuns() {
      return host?.hasActiveRuns ?? false;
    },
  };
}
