import { chmodSync, mkdirSync, realpathSync, statSync, rmSync } from "node:fs";
import { createConnection, createServer } from "node:net";
import { createInterface } from "node:readline";
import { parseArgs } from "node:util";
import { homedir } from "node:os";
import { join, resolve, sep } from "node:path";
import { defaultPort, endpoint } from "@office-bot/shared";
import { OfficeServer, terminalQR } from "@office-bot/host";
import { WorkspaceDirectory } from "../../src/main/workspace/directory";
import { WorkspaceHost } from "../../src/main/workspace/host";
import { serveOffice } from "../../src/main/workspace/remote";
import { shutdownProviders } from "../../src/main/providers";
import { isProvider } from "../../src/shared/chat/providers";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    origin: { type: "string" },
    port: { type: "string" },
    data: { type: "string" },
    provider: { type: "string" },
    probe: { type: "boolean" },
    project: { type: "string", multiple: true },
    help: { type: "boolean" },
  },
});
const help =
  "Start with --origin https://your-private-host [--data path] [--port 4781] [--project path] [--provider codex|claude] [--probe]";
const commands =
  "offices | invite desktop|mobile [workspace ID] | pending | approve CODE | cancel | devices | manage ID on|off | revoke ID";
if (values.help) {
  console.log(help + "\n" + commands);
  process.exit(0);
}
process.umask(0o077);
const data = resolve(values.data ?? join(homedir(), ".office-bot"));
mkdirSync(data, { mode: 0o700, recursive: true });
const profile = realpathSync(data);
const root = values.probe ? join(profile, "probe") : profile;
mkdirSync(root, { mode: 0o700, recursive: true });
if ((statSync(root).mode & 0o077) !== 0)
  throw new Error("Use a private data directory (mode 0700)");
const path = join(root, "control.sock");

async function start() {
  if (!values.origin) throw new Error(help);
  const port = Number(values.port ?? defaultPort);
  const origin = endpoint.parse(values.origin);
  const provider = values.provider ?? "codex";
  if (
    !isProvider(provider) ||
    !Number.isInteger(port) ||
    port < 1 ||
    port > 65535
  )
    throw new Error(help);
  const directory = new WorkspaceDirectory(root);
  const host = new WorkspaceHost(directory, provider, () => {}, true);
  const probe = values.probe;
  const projects = (values.project ?? []).map((p) => realpathSync(resolve(p)));
  for (const path of projects) {
    if (
      !statSync(path).isDirectory() ||
      path === sep ||
      path === root ||
      path.startsWith(root + sep) ||
      root.startsWith(path + sep)
    )
      throw new Error("Invalid project");
  }
  if (!probe) host.open();
  const office = probe ? undefined : serveOffice(host, origin, projects);
  const server =
    office?.server ??
    new OfficeServer(root, origin, (_device, op) => {
      if (op.name !== "summary") throw new Error("Probe only");
      return {
        office: { name: "Connection test", id: "home" },
        agents: [],
        threads: [],
        waiting: 0,
      };
    });
  await server.listen(port);
  const ticker = probe
    ? setInterval(
        () => server.publish({ workspace: "home", topics: ["probe"] }),
        2000,
      )
    : undefined;

  async function command(line: string) {
    const [action, value, workspace] = line.trim().split(/\s+/);
    const devices = server.devices;
    switch (action ?? "") {
      case "offices":
        return directory
          .read()
          .entries.map((e) => e.id + "  " + e.name)
          .join("\n");
      case "invite": {
        if (value !== "mobile" && value !== "desktop")
          throw new Error("Invalid role");
        const selected = directory
          .read()
          .entries.find(
            (entry) => entry.id === (workspace ?? directory.read().current.id),
          );
        if (!selected || (probe && value !== "mobile"))
          throw new Error("Unknown office or role");
        const invitation = await server.invite(
          selected.id,
          probe ? "Connection test" : selected.name,
          value,
        );
        return (
          (value === "mobile" ? (await terminalQR(invitation)) + "\n" : "") +
          invitation
        );
      }
      case "pending": {
        const offer = devices.current;
        return offer?.pending
          ? [
              offer.invitation.role,
              offer.invitation.name,
              offer.pending.name,
              offer.pending.code,
            ].join(" · ")
          : "No pending device";
      }
      case "approve":
        devices.approve(value ?? "");
        return "Approved";
      case "cancel":
        devices.cancel();
        return "Cancelled";
      case "devices":
        return JSON.stringify(devices.devices());
      case "manage": {
        const phone = devices
          .devices()
          .find((item) => item.id === value && item.role === "mobile");
        if (!office || !phone || (workspace !== "on" && workspace !== "off"))
          throw new Error("Invalid phone or management setting");
        await office.control(phone.workspace, {
          type: "management",
          id: phone.id,
          enabled: workspace === "on",
        });
        return "Updated";
      }
      case "revoke":
        server.revoke(value ?? "");
        return "Revoked";
      default:
        return commands;
    }
  }
  rmSync(path, { force: true });
  const admin = createServer((socket) => {
    socket.on("error", () => socket.destroy());
    socket.setTimeout(5000, () => socket.destroy());
    createInterface({ input: socket }).once("line", (line) => {
      void command(line).then(
        (output) => socket.end(output + "\n"),
        () => socket.end("Request rejected\n"),
      );
    });
  });
  admin.listen(path, () => chmodSync(path, 0o600));
  console.log(
    "Office Bot listening on loopback port " + port + ". " + commands,
  );
  createInterface({ input: process.stdin }).on("line", (line) => {
    void command(line).then(console.log, () =>
      console.error("Request rejected"),
    );
  });
  const shutdown = () => {
    clearInterval(ticker);
    admin.close();
    if (office) office.close();
    else server.close();
    host.shutdown();
    shutdownProviders();
    directory.close();
    process.exit(0);
  };
  process.once("SIGTERM", shutdown);
  process.once("SIGINT", shutdown);
}
if (positionals.length) {
  const socket = createConnection(path, () =>
    socket.write(positionals.join(" ") + "\n"),
  );
  socket.pipe(process.stdout);
  socket.on("error", () => {
    console.error("No host running in this data directory");
    process.exitCode = 1;
  });
} else
  void start().catch((error) => {
    console.error(error instanceof Error ? error.message : "Startup failed");
    process.exit(1);
  });
