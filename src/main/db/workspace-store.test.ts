import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { chatLimits } from "#shared/chat/conversation";
import type { Office } from "#shared/office/team";
import { privateSpace } from "#shared/workspace/locations";
import { WorkspaceStore } from "./workspace-store";

const seed: Office = {
  teams: ["dev"],
  assignments: ["a", "b"].map((id, slot) => ({
    agent: { id, name: id },
    teamId: "dev",
    bay: 0,
    slot,
    avatarIndex: 0,
  })),
};
const a = { project: "/first", agentId: "a" };
const b = { ...a, agentId: "b" };

it("keeps facts scoped, searchable after edits, and linked to the original message across threads", () => {
  const store = new WorkspaceStore(":memory:");
  try {
    store.open(seed);
    store.addProject({ ...a, project: privateSpace(a.agentId) }, a.project);
    const request = {
      ...a,
      thread: store.newChat(a),
      id: "one",
      text: "Use pnpm check in this repo",
    };
    store.start(request, "codex");
    store.finish(request, "complete", {
      reply: "Saved",
      memories: [
        { scope: "project", text: "pnpm check" },
        { scope: "agent", text: "personal note" },
      ],
    });
    store.selectLocation({ ...b, project: privateSpace(b.agentId) }, a.project);
    expect(store.memories(b)).toEqual([
      { id: 1, text: "pnpm check", source: request.text, scope: "project" },
    ]);
    expect(store.chat(a, store.newChat(a)).turns).toEqual([]);
    expect(store.memory.recall(a, "[pnpm]")).toEqual([
      "pnpm check",
      "personal note",
    ]);
    store.updateMemory(b, 1, "pnpm verify");
    expect(store.memory.recall(a, "verify")[0]).toBe("pnpm verify");
    store.updateMemory(b, 1, null);
    expect(store.memory.recall(b, "pnpm")).toEqual([]);
    store.addProject(a, "/second");
    expect(store.memories({ ...a, project: "/second" })).toEqual([]);
    expect(
      store.chat({ ...a, project: "/second" }, request.thread).turns[0]?.reply,
    ).toBe("Saved");
  } finally {
    store.db.close();
  }
});

it("enforces the memory budget at persistence and keeps private project facts with their author", () => {
  const store = new WorkspaceStore(":memory:");
  try {
    store.open(seed);
    const owner = { agentId: "a", project: privateSpace("a") };
    const request = {
      ...owner,
      thread: store.newChat(owner),
      id: "facts",
      text: "Preferences",
    };
    store.start(request, "codex");
    store.finish(request, "complete", {
      memories: [
        { scope: "project", text: "  Use pnpm  " },
        { scope: "agent", text: "  " },
        { scope: "agent", text: "x".repeat(chatLimits.memory + 1) },
        { scope: "agent", text: "Keep it short" },
        { scope: "agent", text: "Over budget" },
      ],
    });
    expect(store.memories(owner)).toMatchObject([
      { scope: "agent", text: "Keep it short" },
      { scope: "agent", text: "Use pnpm" },
    ]);
  } finally {
    store.db.close();
  }
});

it("retains the profile and marks an unfinished turn interrupted without executing a duplicate request", () => {
  const dir = mkdtempSync(join(tmpdir(), "office-bot-"));
  const file = join(dir, "workspace.sqlite");
  let store = new WorkspaceStore(file);
  try {
    store.open(seed);
    store.addProject({ ...a, project: privateSpace(a.agentId) }, a.project);
    const model = { id: "sonnet", effort: "medium", fast: false };
    store.change({
      type: "selectModel",
      agentId: "a",
      provider: "claude",
      model,
    });
    store.change({
      type: "editAgent",
      agentId: "a",
      profile: { name: "Ada", avatarIndex: 2 },
    });
    const request = {
      ...a,
      thread: store.newChat(a),
      id: "same",
      text: "Check this",
    };
    expect(store.start(request, "claude")).toBe(true);
    expect(store.start(request, "claude")).toBe(false);
    expect(() => store.start({ ...request, id: "second" }, "codex")).toThrow();
    expect(() =>
      store.start({ ...request, text: "Changed" }, "claude"),
    ).toThrow();
    store.conversations.updateReply(request.id, "First fragment");
    store.db.close();
    store = new WorkspaceStore(file);
    expect(store.open(seed).office.assignments[0]?.agent).toMatchObject({
      name: "Ada",
      provider: "claude",
      model,
    });
    expect(store.start(request, "claude")).toBe(false);
    expect(store.conversations.updateReply(request.id, "Late fragment")).toBe(
      false,
    );
    expect(store.chat(a).turns).toMatchObject([
      { id: "same", status: "interrupted", reply: "First fragment" },
    ]);
    store.finish(request, "complete", {
      reply: "Late completion",
      memories: [{ scope: "project", text: "stale" }],
    });
    expect(store.memories(a)).toEqual([]);
  } finally {
    store.db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

it("keeps an existing thread and its project history when upgrading a workspace with folder-bound chats", () => {
  const dir = mkdtempSync(join(tmpdir(), "office-bot-threads-"));
  const file = join(dir, "workspace.sqlite");
  let store = new WorkspaceStore(file);
  try {
    store.open(seed);
    const own = { agentId: a.agentId, project: privateSpace(a.agentId) };
    const request = {
      ...own,
      thread: store.newChat(own),
      id: "original",
      text: "Before connecting",
    };
    store.start(request, "codex");
    store.finish(request, "complete", { reply: "Please select the repo" });
    store.addProject(own, a.project);
    store.db.exec(
      "ALTER TABLE turn_context DROP COLUMN project; PRAGMA user_version=8;",
    );
    store.db.close();
    store = new WorkspaceStore(file);
    expect(store.chat(a)).toMatchObject({
      thread: request.thread,
      turns: [{ project: own.project, reply: "Please select the repo" }],
    });
    expect(store.chat(a).project).toBe(own.project);
    store.selectLocation(request, a.project);
    const next = {
      ...a,
      thread: request.thread,
      id: "next",
      text: "Connected",
    };
    store.start(next, "codex");
    store.finish(next, "complete", { reply: "Ready" });
    expect(store.chat(a).turns.map((turn) => turn.project)).toEqual([
      own.project,
      a.project,
    ]);
    expect(store.conversations.history()).toHaveLength(1);
  } finally {
    if (store.db.isOpen) store.db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

it("restores old projects without granting their files to agents and rejects stale switches", () => {
  const dir = mkdtempSync(join(tmpdir(), "office-bot-migration-"));
  const file = join(dir, "workspace.sqlite");
  let store = new WorkspaceStore(file);
  const ownA = { ...a, project: privateSpace(a.agentId) };
  const ownB = { ...b, project: privateSpace(b.agentId) };
  try {
    store.open(seed);
    const thread = store.newChat(ownA);
    store.db
      .prepare("UPDATE threads SET project=? WHERE id=?")
      .run(a.project, thread);
    store.db.prepare("INSERT INTO settings VALUES ('project','/recent')").run();
    store.db.exec("PRAGMA user_version=0");
    store.db.close();
    store = new WorkspaceStore(file);
    expect(store.open(seed).locations.projects.sort()).toEqual([
      "/first",
      "/recent",
    ]);
    expect(store.chat(ownB).turns).toEqual([]);
    expect(() => store.chat(a, thread)).toThrow();
    expect(() => store.selectLocation(ownA, a.project)).toThrow();
    store.access.change({
      kind: "agent",
      agentId: a.agentId,
      project: a.project,
      level: "write",
    });
    store.selectLocation(ownA, a.project);
    expect(store.chat(a).thread).toBe(thread);
    expect(() => store.selectLocation(ownA, "/recent")).toThrow();
    expect(() => store.selectLocation(ownB, "/unknown")).toThrow();
    const request = { ...a, thread, id: "running", text: "hello" };
    store.start(request, "codex");
    store.selectLocation(a, ownA.project);
    expect(() =>
      store.access.change({
        kind: "agent",
        agentId: a.agentId,
        project: a.project,
        level: "none",
      }),
    ).toThrow();
    store.finish(request, "stopped");
    expect(store.chat(ownB).turns).toEqual([]);
  } finally {
    store.db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

it("orders team history by latest message and reads a past thread without restoring its file access", () => {
  const store = new WorkspaceStore(":memory:");
  try {
    store.open(seed);
    const ownA = { agentId: "a", project: privateSpace("a") };
    const ownB = { agentId: "b", project: privateSpace("b") };
    const first = { ...ownA, thread: store.newChat(ownA) };
    const second = { ...ownB, thread: store.newChat(ownB) };
    for (const [index, address] of [first, second, first].entries()) {
      const request = {
        ...address,
        id: String(index),
        text: "Message " + index,
      };
      store.start(request, "codex");
      store.finish(request, "complete", { reply: "Reply " + index });
    }
    store.addProject(ownA, a.project);
    expect(store.conversations.history()).toMatchObject([
      { ...first, title: "Message 0" },
      { ...second, title: "Message 1" },
    ]);
    expect(
      store.conversations.transcript(first).turns.map((turn) => turn.reply),
    ).toEqual(["Reply 0", "Reply 2"]);
    expect(store.locations().selected.a).toBe(a.project);
    expect(() => store.chat(ownA, first.thread)).toThrow();
    expect(() =>
      store.conversations.transcript({ ...second, thread: first.thread }),
    ).toThrow();
  } finally {
    store.db.close();
  }
});

it("retains each provider's position after restart and hands off only the missing messages", () => {
  const dir = mkdtempSync(join(tmpdir(), "office-sessions-"));
  const file = join(dir, "workspace.sqlite");
  let store = new WorkspaceStore(file);
  const own = { project: privateSpace("a"), agentId: "a" };
  try {
    store.open(seed);
    const thread = store.newChat(own);
    const first = { ...own, thread, id: "one", text: "Original question" };
    store.start(first, "codex");
    store.conversations.bindSession(thread, "codex", "native-a");
    store.conversations.activity(first.id, {
      kind: "read",
      detail: "README.md",
    });
    store.finish(first, "complete", { reply: "First answer" });
    const second = { ...first, id: "two", text: "Follow-up" };
    store.start(second, "claude");
    store.conversations.bindSession(thread, "claude", "native-b");
    store.finish(second, "complete", { reply: "Second answer" });
    store.db.close();
    store = new WorkspaceStore(file);
    expect(store.conversations.session(thread, "codex")).toEqual({
      id: "native-a",
      lastTurn: "one",
    });
    expect(
      store.conversations.handoff(
        thread,
        store.conversations.session(thread, "codex")?.lastTurn,
      ),
    ).toEqual([{ user: second.text, assistant: "Second answer" }]);
    expect(
      store.conversations.handoff(
        thread,
        store.conversations.session(thread, "claude")?.lastTurn,
      ),
    ).toEqual([]);
    expect(store.chat(own, thread).turns[0]).toMatchObject({
      steps: [{ kind: "read", detail: "README.md" }],
    });
    const completed = store.chat(own, thread).turns[0]!;
    expect(typeof completed.startedAt).toBe("number");
    expect(typeof completed.finishedAt).toBe("number");
    expect(
      store.conversations.session(store.newChat(own), "codex"),
    ).toBeUndefined();
  } finally {
    store.db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

it("keeps draft attachments private to their thread, even when a mixed-file send is retried", () => {
  const store = new WorkspaceStore(":memory:");
  try {
    store.open(seed);
    const own = { agentId: "a", project: privateSpace("a") };
    const request = {
      ...own,
      thread: store.newChat(own),
      id: "note",
      text: "",
    };
    const other = { ...own, thread: store.newChat(own) };
    const file = { id: "f1", name: "release-notes.md" };
    store.addDraftFiles(request, [file]);
    store.addDraftFiles(other, [{ id: "f2", name: "other.md" }]);
    expect(() =>
      store.start({ ...request, fileIds: ["f1", "f2"] }, "codex"),
    ).toThrow();
    expect(store.conversations.transcript(request)).toMatchObject({
      draftFiles: [file],
      turns: [],
    });
    const message = { ...request, fileIds: ["f1"] };
    expect(store.start(message, "codex")).toBe(true);
    expect(store.start(message, "codex")).toBe(false);
    expect(() => store.start({ ...message, fileIds: [] }, "codex")).toThrow();
    expect(store.conversations.transcript(request)).toMatchObject({
      draftFiles: [],
      turns: [{ files: [file] }],
    });
    expect(store.removeDraftFile(request, file.id)).toBe(false);
    expect(store.conversations.sentFiles(other.thread)).toEqual([]);
  } finally {
    store.db.close();
  }
});

it("creates one ticket for a chat approval and rolls back an invalid request with its memories", () => {
  const store = new WorkspaceStore(":memory:");
  try {
    store.open(seed);
    const owner = { agentId: "a", project: privateSpace("a") };
    const thread = store.newChat(owner);
    const message = {
      ...owner,
      thread,
      text: "Draft a plan for approval",
      id: "draft",
    };
    store.start(message, "codex");
    const result = {
      reply: "Release on Friday",
      approvalTitle: "Release plan",
    };
    store.finish(message, "complete", result);
    store.finish(message, "complete", result);
    expect(store.work.tickets.list()).toMatchObject([
      {
        status: "question",
        agentId: null,
        source: message.id,
        chat: { thread },
        questions: [
          { text: result.reply, agentId: owner.agentId, reply: null },
        ],
      },
    ]);
    const invalid = { ...message, id: "invalid" };
    store.start(invalid, "codex");
    expect(() =>
      store.finish(invalid, "complete", {
        ...result,
        approvalTitle: "  ",
        memories: [{ scope: "agent", text: "orphan" }],
      }),
    ).toThrow();
    expect(store.memories(owner)).toEqual([]);
    expect(store.work.tickets.list()).toHaveLength(1);
    store.finish(invalid, "failed");
  } finally {
    store.db.close();
  }
});

it("removes obsolete approvals without leaving a workflow permanently busy", () => {
  const dir = mkdtempSync(join(tmpdir(), "approval-cleanup-"));
  const path = join(dir, "test.db");
  const store = new WorkspaceStore(path);
  try {
    store.db.exec(`
      CREATE TABLE reviews(id TEXT PRIMARY KEY, document TEXT);
      INSERT INTO reviews VALUES ('obsolete','{}');
      INSERT INTO workflows(id, data) VALUES (1,'{}');
      INSERT INTO workflow_runs(flow, data) VALUES
        (1,'{"flowId":1,"status":"waiting"}'),
        (1,'{"flowId":1,"status":"complete"}');
      PRAGMA user_version=3;
    `);
    store.db.close();
    const reopened = new WorkspaceStore(path);
    try {
      expect(
        reopened.db
          .prepare("SELECT name FROM sqlite_master WHERE name='reviews'")
          .get(),
      ).toBeUndefined();
      expect(reopened.work.runs.busy(1)).toBe(false);
      expect(reopened.work.runs.list()).toMatchObject([{ status: "complete" }]);
    } finally {
      reopened.db.close();
    }
  } finally {
    if (store.db.isOpen) store.db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
