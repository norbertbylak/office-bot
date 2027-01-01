import { readSelection } from "../db/ticket-files";
import { maxUploadBytes } from "@office-bot/shared";
import { app, dialog, safeStorage } from "electron";
import {
  rmSync,
  existsSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import {
  OfficeClient,
  beginPairing,
  readInvitation,
  type ConnectionState,
} from "@office-bot/client";
import {
  defaultPort,
  endpoint,
  session,
  z,
  type Control,
  type PairingState,
  type Session,
} from "@office-bot/shared";
import type {
  NotifyWorkspace,
  Workspace,
  WorkspaceTopic,
  Connections,
  ConnectionCommand,
} from "#shared/workspace/bridge";
import type { WorkspaceChange } from "#shared/workspace/directory";
import type { WorkspaceHost } from "./host";
import type { HostActions } from "./management";
import { serveOffice } from "./remote";
import { localRoute, type LocalRoute } from "@office-bot/host/lan";
import { bonjourName, wifiAddress } from "./wifi";

const changes = new Set([
  "team",
  "requests",
  "board",
  "memory",
  "activity",
  "history",
  "files",
  "progress",
]);
function canPersist() {
  return (
    safeStorage.isEncryptionAvailable() &&
    (process.platform !== "linux" ||
      safeStorage.getSelectedStorageBackend() !== "basic_text")
  );
}
export class DesktopConnections {
  private readonly grants = new Map<string, Session>();
  private readonly path: string;
  private readonly sharing: string;
  private pending?: Awaited<ReturnType<typeof beginPairing>> | undefined;
  private active?: OfficeClient | undefined;
  private state: ConnectionState = "offline";
  private unsubscribe?: () => void;
  private local?: ReturnType<typeof serveOffice> | undefined;
  private wifiTimer?: NodeJS.Timeout | undefined;
  private generation = 0;
  private readonly drafts = new Map<string, Map<string, unknown>>();

  constructor(
    root: string,
    private readonly changed: NotifyWorkspace,
    private readonly reload: () => void,
    private readonly reconnect: () => void,
    private readonly actions: HostActions,
  ) {
    this.path = join(root, "paired-hosts.bin");
    this.sharing = join(root, "sharing.json");
    if (canPersist() && existsSync(this.path)) {
      try {
        const { records, selected } = z
          .object({
            records: z.array(session),
            selected: z.string().nullable(),
          })
          .parse(
            JSON.parse(safeStorage.decryptString(readFileSync(this.path))),
          );
        for (const grant of records) this.grants.set(grant.host, grant);
        const active = selected && this.grants.get(selected);
        if (active) this.switchTo(active, true);
      } catch {
        console.warn("Could not restore remote offices");
      }
    }
  }

  get scope() {
    const grant = this.active?.grant;
    return grant ? "remote/" + grant.host + "/" + grant.workspace : undefined;
  }
  private persist() {
    if (!canPersist()) return;
    const data = safeStorage.encryptString(
      JSON.stringify({
        records: [...this.grants.values()],
        selected: this.active?.grant.host ?? null,
      }),
    );
    writeFileSync(this.path + ".tmp", data, { mode: 0o600 });
    renameSync(this.path + ".tmp", this.path);
  }
  private switchTo(grant?: Session, restore = false) {
    this.unsubscribe?.();
    this.active = grant ? new OfficeClient(grant) : undefined;
    this.state = grant ? "connecting" : "offline";
    if (grant) this.grants.set(grant.host, grant);
    if (!restore) this.persist();
    const client = this.active;
    if (client)
      this.unsubscribe = client.subscribe(
        (event) => {
          if (!event) {
            this.reconnect();
            this.changed(
              "board",
              "team",
              "history",
              "activity",
              "requests",
              "progress",
              "files",
              "memory",
              "desktop",
            );
            return;
          }
          if (event.workspace !== client.grant.workspace) return;
          const topics = event.topics.filter(
            (topic) => changes.has(topic) || topic.startsWith("chat:"),
          );
          this.changed(...(topics as WorkspaceTopic[]));
        },
        (state) => {
          this.state = state;
          this.changed("desktop");
        },
      );
    if (!restore) this.reload();
  }
  async manage(command: ConnectionCommand): Promise<Connections> {
    switch (command.type) {
      case "join": {
        const generation = ++this.generation;
        this.pending = undefined;
        const offer = readInvitation(command.value, "desktop");
        const pending = await beginPairing(offer, "Office Bot Desktop");
        if (generation === this.generation) this.pending = pending;
        break;
      }
      case "poll": {
        const pending = this.pending;
        if (!pending) break;
        const grant = await pending.poll();
        if (grant && pending === this.pending) {
          this.pending = undefined;
          this.switchTo(grant);
        }
        break;
      }
      case "cancel":
        this.generation++;
        this.pending = undefined;
        break;
      case "local":
        this.switchTo();
        break;
      case "forget": {
        const grant = this.grants.get(command.host);
        this.grants.delete(command.host);
        for (const key of this.drafts.keys())
          if (key.startsWith("remote/" + command.host + "/"))
            this.drafts.delete(key);
        if (this.active?.grant.host === command.host) this.switchTo();
        else this.persist();
        if (grant)
          void new OfficeClient(grant).call("disconnect").catch(() => {});
        break;
      }
      case "open": {
        const grant = this.grants.get(command.host);
        if (!grant) throw new Error("Missing host");
        const entries = await new OfficeClient(grant).offices();
        const current =
          entries.find((entry) => entry.id === grant.workspace) ?? entries[0];
        if (!current) throw new Error("Missing workspace");
        this.switchTo({ ...grant, workspace: current.id });
        break;
      }
      case "status":
        break;
    }
    return {
      hosts: [...this.grants.values()].map(({ host, endpoint }) => ({
        host,
        endpoint,
      })),
      active: this.active?.grant.host ?? null,
      state: this.state,
      code: this.pending?.code ?? null,
      persistent: canPersist(),
    };
  }

  private async share(host: WorkspaceHost, route: string | LocalRoute) {
    const local = serveOffice(host, route, [], this.actions);
    this.local = local;
    try {
      await local.server.listen(defaultPort);
      if (this.local === local)
        writeFileSync(
          this.sharing,
          JSON.stringify(typeof route === "string" ? route : "wifi"),
          { mode: 0o600 },
        );
    } catch (error) {
      if (this.local === local) {
        local.close();
        this.local = undefined;
      }
      throw error;
    }
  }

  private async refreshWifi(host: WorkspaceHost) {
    const address = wifiAddress();
    if (address && this.local?.server.address === address) return;
    this.local?.close();
    this.local = undefined;
    if (address)
      await this.share(
        host,
        localRoute(host.directory.root, address, bonjourName()),
      );
  }

  private watchWifi(host: WorkspaceHost) {
    this.wifiTimer ??= setInterval(() => {
      void this.refreshWifi(host).catch(() => {
        // Retry after DHCP or a network switch. Never fall back to a public listener.
      });
    }, 15000).unref();
  }

  private stopSharing() {
    clearInterval(this.wifiTimer);
    this.wifiTimer = undefined;
    this.local?.close();
    this.local = undefined;
  }

  restoreSharing(host: WorkspaceHost) {
    if (this.local || this.wifiTimer || !existsSync(this.sharing)) return;
    try {
      const saved: unknown = JSON.parse(readFileSync(this.sharing, "utf8"));
      if (saved === "wifi") this.watchWifi(host);
      const ready =
        saved === "wifi"
          ? this.refreshWifi(host)
          : this.share(host, endpoint.parse(saved));
      void ready.catch(() => console.warn("Could not resume phone sharing"));
    } catch {
      console.warn("Invalid sharing address");
    }
  }

  async devices(
    host: WorkspaceHost | undefined,
    scope: string,
    command: Control,
  ): Promise<PairingState> {
    if (this.active)
      return (await this.active.call("devices", [command])) as PairingState;
    if (!host) throw new Error("Open an office first");
    host.current(scope);
    if (command.type === "disable") {
      rmSync(this.sharing, { force: true });
      this.stopSharing();
    }
    if (command.type === "wifi") {
      if (this.local && !this.wifiTimer)
        throw new Error("Already sharing via HTTPS");
      await this.refreshWifi(host);
      if (!this.local) throw new Error("No private network");
      this.watchWifi(host);
    }
    if (command.type === "invite" && !this.local) {
      if (this.wifiTimer) throw new Error("Already sharing via Wi-Fi");
      await this.share(host, endpoint.parse(command.origin));
    }
    if (!this.local)
      return { origin: "", direct: !!this.wifiTimer, devices: [] };
    return this.local.control(scope, command);
  }

  async open() {
    const client = this.active;
    if (!client) throw new Error("No remote office");
    const workspace = (await client.call("snapshot")) as Workspace;
    const scope = this.scope;
    if (
      !scope ||
      this.active !== client ||
      workspace.directory.current.id !== client.grant.workspace
    )
      throw new Error("Stale office");
    workspace.directory.remote = client.grant.endpoint;
    workspace.scope = scope;
    workspace.drafts = {
      ...workspace.drafts,
      ...Object.fromEntries(this.drafts.get(scope) ?? []),
    };
    return { step: "open" as const, workspace };
  }

  async route(scope: string, key: string, args: unknown[]) {
    const client = this.active;
    if (!client || scope !== this.scope) throw new Error("Stale office");
    if (key === "saveDraft") {
      const drafts = this.drafts.get(scope) ?? new Map<string, unknown>();
      const name = String(args[0]);
      if (args[1] === null) {
        drafts.delete(name);
        if (name.startsWith("answer:") || name.startsWith("ticket:"))
          await client.call("discardUpload", [name]);
      } else drafts.set(name, args[1]);
      this.drafts.set(scope, drafts);
      return;
    }
    if (key === "changeWorkspace") {
      const cmd = args[0] as WorkspaceChange;
      if (cmd.type === "rename") throw new Error("Rename on host");
      const next =
        cmd.type === "switch" ? cmd.id : (await client.create(cmd.name)).id;
      const entries = await client.offices();
      const current = entries.find((entry) => entry.id === next);
      if (!current || this.active !== client) throw new Error("Stale office");
      if (client.grant.workspace !== next)
        this.switchTo({ ...client.grant, workspace: next });
      return { current, entries };
    }
    const polish = app.getLocale().startsWith("pl");
    if (key === "addProject") {
      const paths = z.array(z.string()).parse(await client.call("projects"));
      if (this.active !== client) throw new Error("Stale office");
      const cancel = polish ? "Anuluj" : "Cancel";
      const result = await dialog.showMessageBox({
        message: paths.length
          ? polish
            ? "Wybierz projekt na serwerze"
            : "Choose a server project"
          : polish
            ? "Uruchom serwer z opcją --project /ścieżka, aby udostępnić kolejny projekt."
            : "Start the server with --project /path to make another project available.",
        detail: client.grant.endpoint,
        buttons: [cancel, ...paths],
        cancelId: 0,
        defaultId: 0,
      });
      const root = paths[result.response - 1];
      if (!root || this.active !== client) return null;
      return client.call("addProject", [...args, root]);
    }
    if (["chooseTicketFiles", "chooseFiles", "addSharedFiles"].includes(key)) {
      const cancel =
        key === "chooseTicketFiles" ? [] : key === "chooseFiles" ? false : null;
      const selection = await dialog.showOpenDialog({
        title:
          (polish ? "Wyślij do " : "Upload to ") +
          client.grant.endpoint +
          " (6 MiB)",
        properties: ["openFile", "multiSelections"],
      });
      if (selection.canceled || !selection.filePaths.length) return cancel;
      const files = (
        await readSelection(selection.filePaths, maxUploadBytes)
      ).map(({ name, content }) => ({
        name,
        data: content.toString("base64"),
      }));
      if (this.active !== client) throw new Error("Stale office");
      return client.call("upload", [{ key, args, files }]);
    }
    if (
      [
        "showSharedFolder",
        "showTicketFolder",
        "connect",
        "signIn",
        "resetSetup",
      ].includes(key)
    ) {
      await dialog.showMessageBox({
        message: polish
          ? "Ta czynność wymaga dostępu do komputera z biurem."
          : "Complete this action on the computer running the office.",
        detail: client.grant.endpoint,
      });
      return;
    }
    const data = await client.call(key, args);
    if (this.active !== client) throw new Error("Stale office");
    return data;
  }

  close() {
    this.unsubscribe?.();
    this.stopSharing();
  }
}
