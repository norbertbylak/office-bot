import { contextBridge, ipcRenderer } from "electron";
import type { LimitWindow, Provider } from "#shared/chat/providers";
import type { WorkspaceBridge } from "#shared/workspace/bridge";

// Bind this document to the workspace it opened. Reloading on switch discards
// its listeners and keeps late IPC calls from targeting a different office.
let workspaceId: string | undefined;
type Operations = Omit<WorkspaceBridge, "onChange" | "onProviderUsage">;
function invoke<K extends keyof Operations>(
  channel: K,
  ...args: Parameters<Operations[K]>
): ReturnType<Operations[K]> {
  return ipcRenderer.invoke(
    "workspace:" + channel,
    workspaceId,
    ...args,
  ) as ReturnType<Operations[K]>;
}

const bridge: WorkspaceBridge = {
  connections: (cmd) => invoke("connections", cmd),
  devices: (cmd) => invoke("devices", cmd),
  saveDraft: (key, value) => invoke("saveDraft", key, value),
  office: () => invoke("office"),
  officeActivity: () => invoke("officeActivity"),
  progress: () => invoke("progress"),
  changeProgress: (command) => invoke("changeProgress", command),
  workBoard: () => invoke("workBoard"),
  changeWork: (command, requestId) => invoke("changeWork", command, requestId),
  openWebLink: (url) => invoke("openWebLink", url),
  providerInfo: (provider) => invoke("providerInfo", provider),
  connect: (provider) => invoke("connect", provider),
  changeWorkspace: (command) => invoke("changeWorkspace", command),
  finishSetup: (provider) => invoke("finishSetup", provider),
  resetSetup: () => invoke("resetSetup"),
  removeAgent: (id) => invoke("removeAgent", id),
  removeWorkspace: (id) => invoke("removeWorkspace", id),
  async open(action) {
    const result = await invoke("open", action);
    if (result.step !== "setup")
      workspaceId ??=
        result.workspace.scope ?? result.workspace.directory.current.id;
    return result;
  },
  changeOffice: (command) => invoke("changeOffice", command),
  signIn: (address) => invoke("signIn", address),
  accessRequests: () => invoke("accessRequests"),
  decideAccess: (id, decision) => invoke("decideAccess", id, decision),
  changeAccess: (command) => invoke("changeAccess", command),
  addProject: (address, team, select) =>
    invoke("addProject", address, team, select),
  selectLocation: (address, location) =>
    invoke("selectLocation", address, location),
  review: (address, turnId) => invoke("review", address, turnId),
  history: (ticket) => invoke("history", ticket),
  chat: (agentId, thread) => invoke("chat", agentId, thread),
  memories: (address) => invoke("memories", address),
  sharedFiles: () => invoke("sharedFiles"),
  previewSharedFile: (path) => invoke("previewSharedFile", path),
  showSharedFolder: (path) => invoke("showSharedFolder", path),
  showTicketFolder: (id) => invoke("showTicketFolder", id),
  addSharedFiles: () => invoke("addSharedFiles"),
  chooseTicketFiles: (key, draft) => invoke("chooseTicketFiles", key, draft),
  previewTicketFile: (ticket, file, thumbnail) =>
    invoke("previewTicketFile", ticket, file, thumbnail),
  chooseFiles: (address) => invoke("chooseFiles", address),
  removeFile: (address, id) => invoke("removeFile", address, id),
  newChat: (address) => invoke("newChat", address),
  sendMessage: (request) => invoke("sendMessage", request),
  retryMessage: (address, turnId, confirmed) =>
    invoke("retryMessage", address, turnId, confirmed),
  stop: (address, id) => invoke("stop", address, id),
  updateMemory: (address, id, text) =>
    invoke("updateMemory", address, id, text),
  onProviderUsage: (callback) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      provider: Provider,
      windows: LimitWindow[],
    ) => callback(provider, windows);
    ipcRenderer.on("workspace:provider-usage", listener);
    return () => {
      ipcRenderer.removeListener("workspace:provider-usage", listener);
    };
  },
  onChange: (topic, callback) => {
    const channel = "workspace:changed:" + topic;
    const listener = () => callback();
    ipcRenderer.on(channel, listener);
    if (topic.startsWith("chat:"))
      ipcRenderer.on("workspace:reconnected", listener);
    return () => {
      ipcRenderer.removeListener(channel, listener);
      ipcRenderer.removeListener("workspace:reconnected", listener);
    };
  },
};
ipcRenderer.on("workspace:language", (_event, language: unknown) => {
  if (language === "en" || language === "pl")
    window.dispatchEvent(
      new CustomEvent("office-language", { detail: language }),
    );
});
contextBridge.exposeInMainWorld("officeBot", bridge);
