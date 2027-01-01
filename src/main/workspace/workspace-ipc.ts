import type { HostActions } from "./management";
import { DesktopConnections } from "./connections";
import {
  app,
  BrowserWindow,
  nativeImage,
  dialog,
  ipcMain,
  shell,
  type IpcMainInvokeEvent,
} from "electron";
import { sep } from "node:path";
import { stageTicketFiles } from "../db/ticket-files";
import { imageMediaType } from "./image-media-type";
import { realpath } from "node:fs/promises";
import { officeManager } from "#shared/office/team";
import { defaultProvider, type Provider } from "#shared/chat/providers";
import {
  chatTopic,
  type LaunchResult,
  type NotifyWorkspace,
  type WorkspaceBridge,
} from "#shared/workspace/bridge";

import { registerOperations } from "./operations";
import { ticketCheckout } from "./ticket-worktree";
import { saveDraft } from "../db/drafts";

import { WorkspaceDirectory } from "./directory";
import { removeAgent, WorkspaceHost, type WorkspaceRuntime } from "./host";
import {
  filePreview,
  sharedDirectory,
  sharedFilePath,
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
  const actions: HostActions = {
    async confirmOffice(office, device, command) {
      if (remote.scope) return false;
      const title =
        command.type === "remove"
          ? "Permanently delete this office, including all conversations, tickets and files?"
          : "Allow this phone to change the desktop?";
      const detail = [
        device,
        office,
        command.type,
        "name" in command ? command.name : "",
        command.type === "language" ? command.language : "",
      ]
        .filter(Boolean)
        .join(" · ");
      const result = await dialog.showMessageBox(activeWindow(), {
        type: "warning",
        message: title,
        detail,
        buttons: [
          "Cancel",
          command.type === "remove" ? "Delete office" : "Allow",
        ],
        defaultId: 0,
        cancelId: 0,
      });
      return !remote.scope && result.response === 1;
    },
    reload: () => activeWindow().webContents.reload(),
    language: (code) =>
      activeWindow().webContents.send("workspace:language", code),
    async pickProject() {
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
      return project;
    },
    async showTicketFolder({ store, dataDir }, id) {
      const project = store.work.tickets.get(id).worktreeProject;
      if (!project || !store.locations().projects.includes(project))
        throw new Error("Missing project");
      const tree = await ticketCheckout(dataDir, project, id, false);
      if (!tree || (await shell.openPath(tree.directory)))
        throw new Error("Worktree unavailable");
    },
    async showSharedFolder({ dataDir }, path) {
      if (path !== undefined) {
        shell.showItemInFolder(await sharedFilePath(dataDir, path));
        return;
      }
      const error = await shell.openPath(sharedDirectory(dataDir));
      if (error) throw new Error(error);
    },
    async addSharedFiles({ dataDir, changed }, authorize) {
      const selection = await dialog.showOpenDialog(activeWindow(), {
        properties: ["openFile", "multiSelections"],
      });
      if (selection.canceled) return null;
      authorize();
      try {
        return await importSharedFiles(dataDir, selection.filePaths);
      } finally {
        changed("files");
      }
    },
  };
  const remote = new DesktopConnections(
    directory.root,
    changed,
    () => activeWindow().webContents.reload(),
    () => windowFor()?.webContents.send("workspace:reconnected"),
    actions,
  );
  const localNotify: NotifyWorkspace = (...topics) => {
    if (!remote.scope) changed(...topics);
  };
  app.on("browser-window-focus", () => changed("desktop"));
  const stopUsage = onProviderUsage((provider, windows) => {
    const window = windowFor();
    if (!remote.scope && window && !window.isDestroyed())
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
        if (key !== "connections" && key !== "open") {
          if (remote.scope && scope !== remote.scope)
            throw new Error("Stale workspace");
          if (remote.scope && key !== "devices" && key !== "openWebLink")
            return remote.route(scope, key, args);
        }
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
  handle("connections", (_, command) => remote.manage(command));
  handle("devices", (scope, command) => remote.devices(host, scope, command));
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
  async function openLocal(
    action: "check" | "continue",
  ): Promise<LaunchResult> {
    const firstRun = !directory.setupComplete;
    if (host && !firstRun) return { step: "open", workspace: host.open() };
    const result = await checkConnections(accounts, firstRun);
    loginController.signal.throwIfAborted();
    if (result.connections) {
      const ready = result.connections
        .filter((row) => row.state === "ready")
        .map((row) => row.provider);
      const preferred = ready[0];
      if (!preferred || !firstRun || action !== "continue")
        return { step: "setup", firstRun, connections: result.connections };
      host ??= new WorkspaceHost(directory, preferred, localNotify);
      setupProviders = ready;
      return {
        step: "configure",
        workspace: host.snapshot(),
        providers: setupProviders,
      };
    }
    host ??= new WorkspaceHost(directory, result.provider, localNotify);
    const workspace = host.open();
    remote.restoreSharing(host);
    return { step: "open", workspace };
  }
  // Restoring a remote window must not suspend this computer's offices or phones.
  if (remote.scope && directory.setupComplete)
    void openLocal("check").catch(() => {
      if (!loginController.signal.aborted)
        console.warn("Could not resume local offices");
    });
  handle("open", (_, action) =>
    remote.scope ? remote.open() : openLocal(action),
  );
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
  registerOperations(scoped);
  scoped("saveDraft", ({ store }, key, value) =>
    saveDraft(store.db, key, value),
  );
  scoped("signIn", ({ store }, address) =>
    accounts.signIn(store.checkAddress(address).provider ?? defaultProvider),
  );
  scoped("addProject", async ({ store, changed }, address, team, select) => {
    store.checkAddress(address);
    const project = await actions.pickProject();
    if (!project) return null;
    const locations = store.addProject(address, project, team, select);
    if (select) changed(chatTopic(address.agentId), "history");
    return locations;
  });
  scoped("showTicketFolder", actions.showTicketFolder);
  scoped("showSharedFolder", actions.showSharedFolder);
  scoped("addSharedFiles", (runtime) =>
    actions.addSharedFiles(runtime, () => {}),
  );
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
  app.on("before-quit", () => {
    remote.close();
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
