import { DatabaseSync } from "node:sqlite";
import { randomUUID } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it, onTestFinished, vi } from "vitest";
import { privateSpace } from "#shared/workspace/locations";
import { discardAfterCommit } from "./removal";
import { removeAgent, WorkspaceHost } from "./host";
import { WorkspaceDirectory } from "./directory";
import { openDatabase } from "../db/database";
import { resolveWorkspace } from "./agent-workspace";

const address = { agentId: "mira", project: privateSpace("mira") };

function temporaryRoot() {
  const root = mkdtempSync(join(tmpdir(), "office-workspaces-"));
  onTestFinished(() => rmSync(root, { recursive: true, force: true }));
  return root;
}

it("retries interrupted server setup with restricted defaults and preserves later owner choices", () => {
  const root = temporaryRoot();
  const directory = new WorkspaceDirectory(root);
  const db = openDatabase(join(root, "workspace.sqlite"));
  const reopen = () => new WorkspaceHost(directory, "codex", () => {}, true);
  onTestFinished(() => {
    db.close();
    directory.close();
  });
  for (const setting of ["fullAccess", "automatic"]) {
    db.exec(`CREATE TRIGGER interrupt_setup BEFORE INSERT ON execution_settings
      WHEN NEW.capability='${setting}' BEGIN SELECT RAISE(ABORT, 'interrupted'); END`);
    const host = reopen();
    try {
      expect(() => host.open()).toThrow("interrupted");
    } finally {
      host.shutdown();
      db.exec("DROP TRIGGER interrupt_setup");
    }
  }
  const host = reopen();
  try {
    expect(host.open().locations.execution.defaults).toEqual({
      fullAccess: false,
      automatic: false,
    });
    host.current("home").store.access.change({
      kind: "execution",
      capability: "automatic",
      enabled: true,
    });
  } finally {
    host.shutdown();
  }
  const next = reopen();
  onTestFinished(() => next.shutdown());
  expect(next.open().locations.execution.defaults).toEqual({
    fullAccess: false,
    automatic: true,
  });
});

it("isolates the same agent's files, memory, jobs and wallet while a background turn finishes", () => {
  const root = temporaryRoot();
  const notify = vi.fn();
  const directory = new WorkspaceDirectory(root);
  onTestFinished(() => directory.close());
  const host = new WorkspaceHost(directory, "claude", notify);
  onTestFinished(() => host.shutdown());
  const initial = host.open();
  expect(initial.office.assignments[0]?.agent).toMatchObject({
    name: "Mira",
    role: "manager",
  });
  const home = initial.directory.current.id;
  const first = host.current(home);
  const request = {
    ...address,
    text: "Remember this",
    id: "turn",
    thread: first.store.newChat(address),
  };
  first.store.start(request, "claude");
  first.store.work.change({
    type: "ticket",
    draft: {
      title: "Internal",
      description: "",
      agentId: "mira",
      status: "backlog",
    },
  });
  first.store.change({
    type: "editAgent",
    agentId: "mira",
    profile: { name: "Mira", jobTitle: "Coordinator", avatarIndex: 2 },
  });
  const second = host.change(home, {
    type: "create",
    name: "  Personal  ",
  }).current;
  const other = host.current(second.id);
  expect(second.name).toBe("Personal");
  expect(() => host.current(home)).toThrow("Stale workspace");
  expect(() => host.change(home, { type: "rename", name: "Late" })).toThrow(
    "Stale workspace",
  );
  expect(resolveWorkspace(other.dataDir, address).directory).not.toBe(
    resolveWorkspace(first.dataDir, address).directory,
  );
  notify.mockClear();
  first.store.finish(request, "complete", {
    memories: [{ scope: "agent", text: "Use pnpm" }],
  });
  first.changed("progress");
  expect(notify).not.toHaveBeenCalled();
  expect(other.store.checkAddress(address)).toMatchObject({
    name: "Mira",
    provider: "claude",
  });
  expect(other.store.checkAddress(address).jobTitle).toBeUndefined();
  expect(other.store.progress.read().balance).toBe(0);
  expect(other.store.memories(address)).toEqual([]);
  expect(other.store.work.board().tickets).toEqual([]);
  expect(other.store.conversations.history()).toEqual([]);
  host.change(second.id, { type: "switch", id: home });
  const { store } = host.current(home);
  expect(store.progress.read().balance).toBeGreaterThan(0);
  expect(store.memories(address)).toHaveLength(1);
  expect(store.work.board().tickets).toHaveLength(1);
  expect(store.checkAddress(address).jobTitle).toBe("Coordinator");
});

it("resets the app introduction without losing the selected office or its name", () => {
  const root = temporaryRoot();
  const directory = new WorkspaceDirectory(root);
  expect(directory.setupComplete).toBe(false);
  directory.setupComplete = true;
  const office = directory.change(
    { type: "create", name: "Team" },
    vi.fn(),
  ).current;
  directory.close();
  const reopened = new WorkspaceDirectory(root);
  expect(reopened.setupComplete).toBe(true);
  reopened.setupComplete = false;
  reopened.close();
  const reset = new WorkspaceDirectory(root);
  expect(reset.setupComplete).toBe(false);
  expect(reset.read().current).toEqual(office);
  reset.close();
});

it("retains the active workspace across restart and rolls back an unavailable or invalid target", () => {
  const root = temporaryRoot();
  const setup = new WorkspaceDirectory(root);
  const target = setup.change(
    { type: "create", name: "Studio" },
    vi.fn(),
  ).current;
  setup.close();
  const directory = new WorkspaceDirectory(root);
  onTestFinished(() => directory.close());
  const prepare = vi.fn();
  expect(() =>
    directory.change({ type: "switch", id: "../private" }, prepare),
  ).toThrow();
  expect(() =>
    directory.change({ type: "create", name: " STUDIO " }, prepare),
  ).toThrow();
  expect(() =>
    directory.change({ type: "rename", name: " " }, prepare),
  ).toThrow();
  expect(prepare).not.toHaveBeenCalled();
  expect(() =>
    directory.change({ type: "create", name: "Work" }, () => {
      throw new Error("storage");
    }),
  ).toThrow("storage");
  expect(directory.read().current).toEqual(target);
  expect(directory.read().entries).toHaveLength(2);
});

function openHome() {
  const root = realpathSync(temporaryRoot());
  const directory = new WorkspaceDirectory(root);
  const host = new WorkspaceHost(directory, "codex", vi.fn());
  onTestFinished(() => {
    host.shutdown();
    directory.close();
  });
  const initial = host.open();
  const home = initial.directory.current.id;
  return { root, host, directory, home, runtime: host.current(home) };
}

it("starts each workspace with only Mira and never resurrects deleted offices on restart", () => {
  const { root, host, directory, home, runtime } = openHome();
  directory.setupComplete = true;
  const external = join(root, "project");
  mkdirSync(external);
  runtime.store.addProject(address, external);
  expect(runtime.store.office().assignments.map((s) => s.agent.id)).toEqual([
    "mira",
  ]);
  const shared = join(root, "Shared", "brief.md");
  writeFileSync(shared, "home");
  const studio = host.change(home, { type: "create", name: "Studio" }).current;
  expect(
    host
      .current(studio.id)
      .store.office()
      .assignments.map((s) => s.agent.id),
  ).toEqual(["mira"]);
  const studioShared = join(
    host.current(studio.id).dataDir,
    "Shared",
    "brief.md",
  );
  expect(existsSync(studioShared)).toBe(false);
  writeFileSync(studioShared, "studio");
  expect(() => host.remove(home)).toThrow("Stale workspace");
  host.change(studio.id, { type: "switch", id: home });
  expect(readFileSync(shared, "utf8")).toBe("home");
  runtime.pending++;
  expect(host.remove(home)).toBe("busy");
  runtime.pending--;
  expect(host.remove(home)).toBe("removed");
  expect(existsSync(join(root, "workspace.sqlite"))).toBe(false);
  expect(existsSync(shared)).toBe(false);
  expect(readFileSync(studioShared, "utf8")).toBe("studio");
  expect(existsSync(external)).toBe(true);
  expect(directory.read()).toEqual({ current: studio, entries: [studio] });
  expect(host.remove(studio.id)).toBe("removed");
  expect(existsSync(join(root, "workspaces", studio.id))).toBe(false);
  const restarted = new WorkspaceDirectory(root);
  expect(restarted.setupComplete).toBe(true);
  const { entries, current } = restarted.read();
  restarted.close();
  expect(entries).toEqual([current]);
  expect([home, studio.id]).not.toContain(current.id);
  expect(
    host
      .current(current.id)
      .store.office()
      .assignments.map((s) => s.agent.id),
  ).toEqual(["mira"]);
});

it("protects the manager and busy agents, then releases work and removes only the deleted agent’s local data", () => {
  const { root, runtime } = openHome();
  const { store } = runtime;
  const { work } = store;
  expect(() => removeAgent(runtime, "mira")).toThrow();
  store.change({
    type: "addAgent",
    agent: { id: "dev", name: "Dev" },
    teamId: "left",
  });
  const dev = { agentId: "dev", project: privateSpace("dev") };
  const own = resolveWorkspace(root, dev).directory;
  const keep = resolveWorkspace(root, address).directory;
  const file = { id: randomUUID(), name: "spec.md" };
  const attachment = join(root, "attachments", file.id);
  mkdirSync(attachment, { recursive: true });
  const message = {
    ...dev,
    id: "turn",
    thread: store.newChat(dev),
    text: "Remember",
    fileIds: [file.id],
  };
  store.addDraftFiles(message, [file]);
  store.start(message, "codex");
  expect(removeAgent(runtime, "dev")).toBe("busy");
  expect(existsSync(own)).toBe(true);
  store.finish(message, "complete", {
    memories: [{ scope: "agent", text: "Use pnpm" }],
  });
  work.change({
    type: "ticket",
    draft: { title: "Fix", description: "", status: "backlog", agentId: "dev" },
  });
  work.change({
    type: "workflow",
    draft: {
      name: "Daily",
      schedule: "interval",
      minutes: 5,
      time: "09:00",
      steps: [
        { agentId: "dev", prompt: "Test", approval: false },
        {
          kind: "condition",
          agentId: "dev",
          prompt: "truthy",
          approval: false,
        },
      ],
    },
    enabled: true,
  });
  work.change({ type: "run", current: work.flows.get(1) });
  expect(removeAgent(runtime, "dev")).toBe("activeFlow");
  expect(existsSync(attachment)).toBe(true);
  work.change({ type: "cancel", runId: 1 });
  expect(removeAgent(runtime, "dev")).toMatchObject({
    office: { assignments: [{ agent: { id: "mira" } }] },
  });
  expect(() => removeAgent(runtime, "dev")).toThrow();
  expect(existsSync(keep)).toBe(true);
  expect(existsSync(own)).toBe(false);
  expect(existsSync(attachment)).toBe(false);
  expect(store.conversations.history()).toEqual([]);
  expect(store.db.prepare("SELECT * FROM facts").all()).toEqual([]);
  expect(store.db.prepare("PRAGMA foreign_key_check").all()).toEqual([]);
  expect(work.tickets.get(1)).toMatchObject({
    agentId: null,
    project: null,
    status: "backlog",
  });
  const flow = work.flows.get(1);
  expect(flow).toMatchObject({
    next: null,
    steps: [
      { agentId: "", prompt: "Test" },
      { agentId: "", kind: "condition" },
    ],
  });
  expect(() => work.change({ type: "resume", current: flow })).toThrow();
  work.change({
    type: "workflow",
    current: flow,
    enabled: true,
    draft: {
      ...flow,
      steps: [{ ...flow.steps[0]!, agentId: "mira" }, flow.steps[1]!],
    },
  });
  expect(work.flows.get(1).steps[1]).toMatchObject({
    kind: "condition",
    prompt: "truthy",
    agentId: "mira",
    project: address.project,
  });
  expect(work.flows.get(1).next).toBeTypeOf("number");
});

it("restores staged files when a database change fails", () => {
  const root = realpathSync(temporaryRoot());
  const file = join(root, "workspace.sqlite");
  writeFileSync(file, "original");
  expect(() =>
    discardAfterCommit(root, [file], () => {
      throw new Error("storage");
    }),
  ).toThrow("storage");
  expect(readFileSync(file, "utf8")).toBe("original");
});

it("keeps a pending document editable without routing an answer to a deleted author", () => {
  const { runtime } = openHome();
  const { store } = runtime;
  store.change({
    type: "addAgent",
    agent: { id: "writer", name: "Writer" },
    teamId: "left",
  });
  const author = { agentId: "writer", project: privateSpace("writer") };
  const turn = {
    ...author,
    thread: store.newChat(author),
    text: "Draft",
    id: "draft",
  };
  store.start(turn, "codex");
  store.finish(turn, "complete", {
    approvalTitle: "Release notes",
    reply: "Draft for review",
  });
  const pending = store.work.tickets.get(1);
  expect(pending.status).toBe("question");
  removeAgent(runtime, author.agentId);
  const released = store.work.tickets.get(1);
  expect(released).toMatchObject({
    status: "blocked",
    agentId: null,
    chat: null,
    note: "Draft for review",
  });
  expect(() =>
    store.work.change({
      type: "answerTicket",
      current: pending,
      reply: { choice: "approve", comment: "" },
    }),
  ).toThrow();
  store.work.change({
    type: "ticket",
    current: released,
    draft: { ...released, agentId: "mira", status: "backlog" },
  });
  expect(store.work.tickets.get(1).agentId).toBe("mira");
});

it("does not seed an older home office into a newer workspace directory", () => {
  const root = temporaryRoot();
  const path = join(root, "directory.sqlite");
  const db = new DatabaseSync(path);
  db.exec("PRAGMA user_version=2");
  db.close();
  const before = readFileSync(path);
  expect(() => new WorkspaceDirectory(root)).toThrow(
    "Unsupported workspace database version",
  );
  expect(readFileSync(path).equals(before)).toBe(true);
});
