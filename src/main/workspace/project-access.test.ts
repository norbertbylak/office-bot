import { mkdirSync, realpathSync } from "node:fs";
import { dirname, join } from "node:path";
import { it, expect, vi } from "vitest";
import {
  privateSpace,
  computerSpace,
  projectAccess,
} from "#shared/workspace/locations";
import { setup, address, task, flow } from "../work/work-fixture";
import { codexPermissions } from "../providers/codex/permissions";
import { claudePermissions } from "../providers/claude/permissions";
import { jobRequest } from "../work/job";
import { WorkspaceStore } from "../db/workspace-store";

const dev = { agentId: "dev", project: privateSpace("dev") };

function office(shared = true) {
  const fixture = setup();
  const root = realpathSync(dirname(fixture.path));
  const project = join(root, "demo");
  mkdirSync(project);
  const { store } = fixture;
  store.addProject(address, project, shared ? "write" : "none");
  const lead = { ...address, project };
  const peer = { ...dev, project };
  const request = {
    ...lead,
    thread: store.newChat(lead),
    id: "ask",
    text: "Ask dev",
  };
  const ask = {
    reply: "Checking",
    tool: {
      name: "ask_agent",
      scope: "project",
      agentId: "dev",
      question: "Which build?",
    },
  } as const;
  return { ...fixture, project, lead, peer, root, request, ask };
}

function projectsInPrompt(prompt: string): unknown {
  const context = JSON.parse(prompt.split("\n").at(-1)!) as {
    work: { projects: unknown };
  };
  return context.work.projects;
}

it.each(["lead", "dev"])(
  "refreshes projects for %s on the same thread without mounting or recalling other projects",
  async (agentId) => {
    const { chat, store, provider, root, lead, idle } = office();
    const other = join(root, "projects");
    mkdirSync(other);
    store.addProject(dev, other);
    const related = { agentId: "dev", project: other };
    const source = {
      ...related,
      thread: store.newChat(related),
      id: "note",
      text: "Remember",
    };
    store.start(source, "codex");
    store.finish(source, "complete", {
      reply: "Saved",
      memories: [{ scope: "project", text: "Private convention" }],
    });

    store.selectLocation(related, lead.project);
    const active = { agentId, project: lead.project };
    const thread = store.newChat(active);
    const list = async (id: string) => {
      chat.sendMessage({ ...active, thread, id, text: "List my projects" });
      await idle();
      const turn = provider.mock.calls.at(-1)![0];
      expect(turn.workspace.directory).toBe(lead.project);
      expect(turn.prompt).not.toContain(other);
      expect(turn.prompt).not.toContain("Private convention");
      return projectsInPrompt(turn.prompt);
    };
    const current = { name: "demo", access: "write" };
    expect(await list("first")).toEqual({
      mode: "project",
      current,
      others: [{ name: "projects", access: "write" }],
    });
    for (const level of ["read", "none"] as const) {
      store.access.change({
        kind: "agent",
        agentId,
        project: other,
        level,
      });
      expect(await list(level)).toEqual({
        mode: "project",
        current,
        others: level === "none" ? [] : [{ name: "projects", access: level }],
      });
    }
    expect(() => store.selectLocation(active, other)).toThrow(
      "Project access denied",
    );
    expect(store.access.current(agentId)).toBe(lead.project);
  },
);

it("omits inaccessible projects in private chats", async () => {
  const { chat, store, request, provider, root, idle } = office(false);
  const path = join(root, "visible");
  mkdirSync(path);
  store.addProject(dev, path, "read", false);
  provider.mockResolvedValueOnce({ reply: "", tool: { name: "permissions" } });
  chat.sendMessage({
    ...request,
    ...dev,
    id: "private",
    thread: store.newChat(dev),
  });
  await idle();
  const turn = provider.mock.calls.at(-1)![0];
  expect(provider.mock.calls[1]![0].prompt).not.toContain('"demo"');
  expect(projectsInPrompt(turn.prompt)).toEqual({
    mode: "private",
    current: null,
    others: [{ name: "visible", access: "read" }],
  });
});

it.each(["dev", "lead"])(
  "keeps %s in the thread’s read-only project until access is revoked without changing the default",
  async (agentId) => {
    const { chat, store, project, provider, lead, idle } = office();
    store.selectLocation(lead, address.project);
    const home = { agentId, project: privateSpace(agentId) };
    store.access.change({ kind: "agent", agentId, project, level: "read" });
    const thread = store.newChat(home);
    provider.mockImplementationOnce(({ bind }) => {
      bind("private-session");
      return Promise.resolve({
        reply: "",
        tool: { name: "use_project" as const, project: "demo" },
      });
    });
    chat.sendMessage({ ...home, thread, id: "lookup", text: "Check demo" });
    await idle();
    expect(provider).toHaveBeenCalledTimes(2);
    const target = provider.mock.calls[1]![0];
    expect(target.sessionId).toBeUndefined();
    expect(target.workspace).toMatchObject({
      directory: project,
      readOnly: true,
    });
    expect(store.access.current(agentId)).toBe(home.project);
    expect(store.chat(home)).toMatchObject({
      thread,
      turns: [{ id: "lookup", project, status: "complete" }],
    });
    const next = { ...home, thread, id: "next", text: "Continue" };
    expect(() => chat.sendMessage(next)).toThrow("Stale workspace");
    chat.sendMessage({ ...next, project: store.chat(home, thread).project });
    await idle();
    expect(provider.mock.calls[2]![0].workspace).toMatchObject({
      directory: project,
      readOnly: true,
    });
    const another = store.newChat(home);
    expect(store.chat(home, another).project).toBe(home.project);
    store.access.change({ kind: "agent", agentId, project, level: "none" });
    expect(store.chat(home, thread)).toMatchObject({
      project: home.project,
      projectUnavailable: true,
    });
    expect(() => chat.sendMessage({ ...next, project, id: "stale" })).toThrow();
    chat.sendMessage({ ...next, id: "private" });
    await idle();
    expect(provider.mock.calls[3]![0].workspace.directory).toBe(
      provider.mock.calls[0]![0].workspace.directory,
    );
    expect(provider.mock.calls[3]![0].prompt).not.toContain('"demo"');
  },
);

it.each(["denied", "path", "ambiguous"])(
  "does not enter a project when the requested name is %s",
  async (reason) => {
    const { chat, store, project, provider, root, idle } = office(
      reason !== "denied",
    );
    if (reason === "ambiguous") {
      const other = join(root, "other", "demo");
      mkdirSync(other, { recursive: true });
      store.addProject(dev, other, "write", false);
    }
    const thread = store.newChat(dev);
    provider.mockResolvedValueOnce({
      reply: "",
      tool: {
        name: "use_project",
        project: reason === "path" ? project : "demo",
      },
    });
    chat.sendMessage({ ...dev, thread, id: "lookup", text: "Check demo" });
    await idle();
    expect(provider).toHaveBeenCalledTimes(1);
    expect(store.chat(dev).turns).toMatchObject([
      { project: dev.project, status: "denied" },
    ]);
  },
);

it("keeps explicit exceptions across team changes, restarts and later hires", () => {
  const { store, project, peer, path, lead } = office();
  store.access.change({ ...peer, kind: "agent", level: "none" });
  store.access.change({ kind: "team", project, level: "read" });
  store.change({
    type: "addAgent",
    agent: { id: "new", name: "Jan" },
    teamId: "one",
  });
  store.db.close();
  const reopened = new WorkspaceStore(path);
  try {
    expect(
      projectAccess(reopened.locations(), { project, agentId: "new" }),
    ).toBe("read");
    expect(projectAccess(reopened.locations(), peer)).toBe("none");
    expect(() => reopened.addProject(dev, project)).toThrow();
    expect(() => reopened.addProject(lead, join(project, "private"))).toThrow();
    reopened.access.change({ kind: "agent", ...peer, level: null });
    expect(projectAccess(reopened.locations(), peer)).toBe("read");
    reopened.selectLocation(dev, project);
    reopened.access.change({ ...peer, kind: "agent", level: "none" });
    expect(reopened.access.current("dev")).toBe(dev.project);
    expect(() => reopened.newChat(peer)).toThrow();
  } finally {
    reopened.db.close();
  }
});

it("shares only the office folder across private chats and restricts both providers during consultation", async () => {
  const { store, root } = office();
  store.access.change({
    kind: "execution",
    capability: "fullAccess",
    enabled: false,
  });
  const shared = join(root, "Shared");
  const run = store.access.workspace(root, dev);
  expect(run.sharedDirectory).toBe(shared);
  expect(run.directory).not.toBe(
    store.access.workspace(root, address).directory,
  );
  expect(codexPermissions(run).join(" ")).toContain(
    JSON.stringify(shared) + '="write"',
  );
  expect(JSON.parse(claudePermissions(run, "/scratch")[1]!)).toMatchObject({
    sandbox: { filesystem: { allowWrite: ["/scratch", shared] } },
  });
  await store.access.consult(root, dev, false, (peer) => {
    expect(peer.directory).not.toBe(run.directory);
    expect(codexPermissions(peer).join(" ")).toContain(
      JSON.stringify(shared) + '="read"',
    );
    expect(JSON.parse(claudePermissions(peer, "/scratch")[1]!)).toMatchObject({
      sandbox: {
        filesystem: {
          allowWrite: ["/scratch"],
          denyWrite: [peer.directory, shared],
        },
      },
    });
    return Promise.resolve();
  });
});

it("restricts all working directories and discards writable sessions on a folder restriction", () => {
  const { store, peer, project, root } = office();
  const computer = computerSpace("dev");
  const previous = store.newChat(dev);
  store.conversations.bindSession(previous, "codex", "private-session");
  store.selectLocation(dev, project);
  const thread = store.newChat(peer);
  store.conversations.bindSession(thread, "codex", "native");
  store.access.change({ kind: "agent", ...peer, level: "read" });
  expect(store.conversations.session(thread, "codex")).toBeUndefined();
  const run = store.access.workspace(root, peer);
  expect(run).toMatchObject({
    fullAccess: false,
    readOnly: true,
    directory: project,
  });
  expect(codexPermissions(run).join(" ")).toContain(
    JSON.stringify(project) + '="read"',
  );
  const settings: unknown = JSON.parse(claudePermissions(run, "/scratch")[1]!);
  expect(settings).toMatchObject({
    sandbox: { filesystem: { denyWrite: [project, join(root, "Shared")] } },
  });
  expect(store.conversations.session(previous, "codex")).toBeUndefined();
  expect(store.access.workspace(root, dev)).toMatchObject({
    fullAccess: false,
  });
  expect(store.access.current("dev")).toBe(project);
  expect(() =>
    store.access.workspace(root, { ...dev, project: computer }),
  ).toThrow();
});

it("never sends a pending question after stop, nor accepts a stale grant", async () => {
  const { chat, store, provider, ask, request, idle, peer } = office(false);
  provider.mockResolvedValueOnce(ask);
  chat.sendMessage(request);
  await vi.waitFor(() => expect(chat.requests.list()).toHaveLength(1));
  const pending = chat.requests.list()[0]!;
  chat.stop(request, request.id);
  expect(() => chat.requests.decide(pending.id, "always")).toThrow();
  await idle();
  expect(chat.requests.list()).toEqual([]);
  expect(provider).toHaveBeenCalledTimes(1);
  expect(store.access.canUse(peer)).toBe(false);
});

it("only grants the manager's exact project request on human confirmation", async () => {
  const { chat, store, provider, request, idle, peer } = office(false);
  provider.mockResolvedValueOnce({
    reply: "Grant",
    tool: {
      name: "request_access",
      agentId: "dev",
      level: "write",
      reason: "Build",
    },
  });
  chat.sendMessage(request);
  await vi.waitFor(() => expect(chat.requests.list()).toHaveLength(1));
  const pending = chat.requests.list()[0]!;
  expect(() => chat.requests.decide(pending.id, "once")).toThrow();
  expect(store.access.canUse(peer)).toBe(false);
  chat.requests.decide(pending.id, "always");
  expect(() => chat.requests.decide(pending.id, "always")).toThrow();
  await idle();
  expect(
    store.conversations.transcript(request).turns[0]?.steps.at(-1),
  ).toMatchObject({ kind: "accessGranted", granted: "write", detail: "dev" });
  expect(projectAccess(store.locations(), peer)).toBe("write");
  expect(store.access.current("dev")).toBe(dev.project);
});

it("limits a one-time consultation to the source project and keeps private data out of other calls", async () => {
  const { chat, store, provider, ask, request, idle, peer, project } =
    office(false);
  const other = {
    ...dev,
    thread: store.newChat(dev),
    text: "Private",
    id: "private",
  };
  store.start(other, "codex");
  store.finish(other, "complete", {
    reply: "UNRELATED",
    memories: [{ scope: "agent", text: "UNRELATED" }],
  });
  provider
    .mockResolvedValueOnce(ask)
    .mockResolvedValueOnce({ reply: "OK" })
    .mockResolvedValueOnce({ reply: "Dev confirmed." })
    .mockResolvedValueOnce(ask);
  chat.sendMessage(request);
  await vi.waitFor(() => expect(chat.requests.list()).toHaveLength(1));
  expect(provider).toHaveBeenCalledTimes(1);
  chat.requests.decide(chat.requests.list()[0]!.id, "once");
  await idle();
  const result = provider.mock.calls[1]![0];
  expect(result.workspace).toMatchObject({
    directory: project,
    readOnly: true,
    fullAccess: false,
  });
  expect(result.prompt).not.toContain("UNRELATED");
  expect(result.sessionId).toBeUndefined();
  expect(store.access.canUse(peer)).toBe(false);
  chat.sendMessage({ ...request, id: "again" });
  await vi.waitFor(() => expect(chat.requests.list()).toHaveLength(1));
  chat.requests.decide(chat.requests.list()[0]!.id, "deny");
  await idle();
  expect(provider).toHaveBeenCalledTimes(4);
  expect(store.conversations.transcript(request).turns.at(-1)?.status).toBe(
    "denied",
  );
});

it("keeps a chat on folder changes, resets CLI sessions and omits other folders’ history from the next turn", async () => {
  const { store, chat, request, lead, project, provider, idle } = office();
  store.start(request, "codex");
  store.conversations.bindSession(request.thread, "codex", "first");
  store.finish(request, "complete", { reply: "Project-specific finding" });
  store.addDraftFiles(request, [{ id: "draft", name: "Notes.txt" }]);
  store.selectLocation(request, address.project);
  expect(store.chat(address)).toMatchObject({
    thread: request.thread,
    draftFiles: [{ id: "draft" }],
    turns: [{ project }],
  });
  const next = {
    ...address,
    id: "next",
    thread: request.thread,
    text: "Continue here",
  };
  expect(() => store.start({ ...request, id: "stale" }, "codex")).toThrow();
  chat.sendMessage(next);
  await idle();
  const turn = provider.mock.calls[0]![0];
  expect(turn.sessionId).toBeUndefined();
  expect(turn.prompt).not.toContain("Project-specific finding");
  expect(store.conversations.search(address, "finding", 0).items).toHaveLength(
    0,
  );
  expect(store.conversations.search(lead, "finding", 0).items).toHaveLength(1);
  store.conversations.bindSession(request.thread, "codex", "second");
  store.access.change({ ...lead, kind: "agent", level: "none" });
  chat.sendMessage({ ...next, id: "third" });
  await idle();
  const last = provider.mock.calls[1]![0];
  expect(last.sessionId).toBeUndefined();
  expect(last.prompt).not.toContain("Project-specific finding");
  expect(store.chat(address).turns.map((t) => t.project)).toEqual([
    project,
    address.project,
    address.project,
  ]);
});

it("resumes a clarification in the worker's newly selected read-only folder without creating another chat", async () => {
  const { store, work, dispatch, provider, project, idle, peer } = office();
  provider
    .mockResolvedValueOnce({
      reply: "Missing sources",
      question: { text: "Connect the repo?", suggestions: [], humanOnly: true },
      outcome: "blocked",
    })
    .mockResolvedValueOnce({ reply: "Found sources", outcome: "done" });
  dispatch.change({ type: "ticket", draft: task });
  await idle();
  const current = work.tickets.get(1);
  expect(current.status).toBe("question");
  store.access.change({ ...peer, kind: "agent", level: "read" });
  store.selectLocation(dev, project);
  dispatch.change({
    type: "answerTicket",
    current,
    reply: { choice: null, comment: "Connected" },
  });
  await idle();
  expect(provider.mock.calls[1]![0].workspace).toMatchObject({
    directory: project,
    readOnly: true,
    fullAccess: false,
  });
  expect(work.tickets.get(1)).toMatchObject({
    status: "done",
    chat: { thread: current.chat!.thread, project },
  });
});

it("rejects a stale ticket launch and resolves the worker folder again when dequeued", async () => {
  const { store, work, project, provider, dispatch, idle } = office();
  work.change({ type: "ticket", draft: task });
  const history = store.conversations.history();
  const [stale] = work.queuedJobs();
  store.selectLocation(dev, project);
  expect(() => store.start(jobRequest(stale!), "codex", stale)).toThrow();
  expect(work.tickets.get(1).status).toBe("todo");
  expect(store.conversations.history()).toEqual(history);
  provider.mockResolvedValueOnce({ reply: "Ready", outcome: "done" });
  dispatch.tick();
  await idle();
  expect(provider.mock.calls[0]![0].workspace.directory).toBe(project);
});

it("keeps a running ticket and a queued workflow bound when a chat changes folder", async () => {
  const { store, project, root, provider, idle, work, dispatch, peer } =
    office();
  store.selectLocation(dev, project);
  work.change({ type: "ticket", draft: task });
  work.change({ type: "workflow", draft: flow, enabled: false });
  const wait = Promise.withResolvers<{ reply: string; outcome: "done" }>();
  provider.mockReturnValueOnce(wait.promise);
  dispatch.tick();
  await vi.waitFor(() => expect(provider).toHaveBeenCalledTimes(1));
  const other = join(root, "other");
  mkdirSync(other);
  store.addProject(peer, other);
  expect(() =>
    store.access.change({ kind: "team", project, level: "none" }),
  ).toThrow();
  wait.resolve({ reply: "Done", outcome: "done" });
  await idle();
  expect(work.tickets.get(1)).toMatchObject({
    status: "done",
    project,
    chat: peer,
  });
  store.selectLocation({ ...address, project }, address.project);
  dispatch.change({ type: "run", current: work.flows.get(1) });
  await idle();
  expect(provider.mock.calls[1]![0].workspace.directory).toBe(project);
  expect(store.access.current("dev")).toBe(other);
});

it("blocks queued work on revocation without falling back to the private directory", () => {
  const { store, work, dispatch, provider, peer, project } = office();
  work.change({ type: "ticket", draft: { ...task, project } });
  store.access.change({ ...peer, kind: "agent", level: "none" });
  dispatch.tick();
  expect(provider).not.toHaveBeenCalled();
  expect(work.tickets.get(1).status).toBe("blocked");
});

it("keeps ticket proposals made with read-only access out of a writer's automatic queue", async () => {
  const { store, provider, chat, idle, request, dispatch, work, lead } =
    office();
  store.access.change({ ...lead, kind: "agent", level: "read" });
  provider.mockResolvedValueOnce({
    reply: "Draft",
    tickets: [{ ...task, backlog: false }],
  });
  chat.sendMessage(request);
  await idle();
  dispatch.tick();
  expect(work.tickets.get(1)).toMatchObject({
    status: "backlog",
    project: lead.project,
  });
  expect(provider).toHaveBeenCalledTimes(1);
});

it("does not forward a previous step's result after its project becomes inaccessible", async () => {
  const { store, provider, idle, work, dispatch, peer, project } = office();
  work.change({
    type: "workflow",
    draft: {
      ...flow,
      steps: [
        { agentId: "lead", prompt: "Read", project, approval: false },
        { agentId: "dev", prompt: "Review", approval: false },
      ],
    },
    enabled: false,
  });
  provider.mockResolvedValueOnce({ reply: "Private result", outcome: "done" });
  dispatch.change({ type: "run", current: work.flows.get(1) });
  await idle();
  store.access.change({ ...peer, kind: "agent", level: "none" });
  dispatch.tick();
  expect(work.runs.get(1).status).toBe("workspace");
  expect(provider).toHaveBeenCalledTimes(1);
});

it("answers a Shared question without prompting for an unrelated private project or including private activity", async () => {
  const { store, chat, peer, request, provider, ask, idle, root } =
    office(false);
  const prior = {
    ...dev,
    thread: store.newChat(dev),
    id: "prior",
    text: "Confidential",
  };
  store.start(prior, "codex");
  store.finish(prior, "complete", { reply: "secret activity" });
  provider
    .mockResolvedValueOnce({
      ...ask,
      tool: { ...ask.tool, scope: "shared", question: "Read Shared/brief.md" },
    })
    .mockResolvedValueOnce({ reply: "Order #42" })
    .mockResolvedValueOnce({ reply: "Dev found Order #42." });
  chat.sendMessage(request);
  await idle();
  const turn = provider.mock.calls[1]![0];
  expect(turn.workspace).toMatchObject({
    directory: join(root, "consultations"),
    readOnly: true,
    sharedDirectory: join(root, "Shared"),
  });
  expect(turn.prompt).not.toContain("secret activity");
  const continuation = provider.mock.calls[2]![0];
  expect(continuation.prompt).toContain("Order #42");
  expect(continuation.prompt).not.toContain("secret activity");
  expect(turn.prompt).not.toContain('"projects":');
  expect(store.access.canUse(peer)).toBe(false);
  expect(store.conversations.transcript(request).turns[0]?.reply).toContain(
    "Order #42",
  );
});

it("applies workspace defaults in projects, persists per-agent overrides and restores inheritance", () => {
  const { store, path, root, peer, lead } = office();
  const defaults = { fullAccess: true, automatic: true };
  expect(store.access.workspace(root, peer)).toMatchObject({
    ...defaults,
    directory: peer.project,
  });
  expect(store.access.workspace(root, dev)).toMatchObject(defaults);
  store.access.change({
    kind: "execution",
    capability: "automatic",
    enabled: false,
  });
  store.access.change({
    kind: "execution",
    capability: "automatic",
    enabled: true,
    agentId: "dev",
  });
  // Retired global and agent settings must not break startup or mask current permissions.
  store.db.exec(`INSERT INTO execution_settings VALUES
    ('', 'computerUse', 1), ('dev', 'computerUse', 0), ('lead', 'computerUse', 1)`);
  store.db.close();
  const reopened = new WorkspaceStore(path);
  try {
    expect(reopened.locations().execution).toEqual({
      defaults: { fullAccess: true, automatic: false },
      overrides: { dev: { automatic: true } },
    });
    expect(reopened.access.workspace(root, peer)).toMatchObject(defaults);
    expect(reopened.access.workspace(root, lead)).toMatchObject({
      ...defaults,
      automatic: false,
    });
    reopened.access.change({
      kind: "execution",
      capability: "automatic",
      enabled: null,
      agentId: "dev",
    });
    expect(reopened.access.workspace(root, peer).automatic).toBe(false);
  } finally {
    reopened.db.close();
  }
});

it("rejects a workspace downgrade while an affected agent is running and drops the stale session afterwards", () => {
  const { store, request, root, lead } = office();
  store.start(request, "codex");
  const change = {
    kind: "execution",
    capability: "fullAccess",
    enabled: false,
  } as const;
  expect(() => store.access.change(change)).toThrow("Project in use");
  expect(store.access.workspace(root, lead).fullAccess).toBe(true);
  store.conversations.bindSession(request.thread, "codex", "full");
  store.finish(request, "complete", { reply: "Done" });
  store.access.change(change);
  expect(store.conversations.session(request.thread, "codex")).toBeUndefined();
  expect(store.access.workspace(root, lead).fullAccess).toBe(false);
});

it("never persists an approval for a CLI operation or accepts a decision after Stop", async () => {
  const { chat, store, provider, request, idle } = office();
  store.access.change({
    kind: "execution",
    capability: "automatic",
    enabled: false,
  });
  provider.mockImplementationOnce(async ({ approve, signal }) => {
    await approve!("command", "node verify.cjs", signal);
    return { reply: "Finished" };
  });
  chat.sendMessage(request);
  await vi.waitFor(() => expect(chat.requests.list()).toHaveLength(1));
  const pending = chat.requests.list()[0]!;
  expect(pending.operation).toBe("command");
  expect(() => chat.requests.decide(pending.id, "always")).toThrow();
  chat.stop(request, request.id);
  expect(() => chat.requests.decide(pending.id, "once")).toThrow();
  await idle();
  expect(chat.requests.list()).toEqual([]);
  expect(store.locations().execution.defaults.automatic).toBe(false);
});

it("keeps earlier files and unrelated ticket descriptions out of a different provider's prompt", async () => {
  const { store, chat, request, provider, idle, work } = office();
  work.change({
    type: "ticket",
    draft: { ...task, status: "backlog", description: "BOARD-MARKER" },
  });
  store.addDraftFiles(request, [{ id: "original", name: "FILE-MARKER.txt" }]);
  store.start({ ...request, fileIds: ["original"] }, "codex");
  store.conversations.bindSession(request.thread, "codex", "native");
  store.finish(request, "complete", { reply: "Earlier reply" });
  store.change({
    type: "selectModel",
    agentId: request.agentId,
    provider: "claude",
    model: { id: "default", effort: "", fast: false },
  });
  chat.sendMessage({ ...request, id: "switch" });
  await idle();
  const turn = provider.mock.calls[0]![0];
  expect(turn.sessionId).toBeUndefined();
  expect(turn.prompt).toContain("Earlier reply");
  expect(turn.prompt).not.toMatch(/FILE-MARKER|BOARD-MARKER/);
  expect(turn.workspace.readableFiles).toEqual([]);
});

it("keeps explicit settings equal to the old defaults when migrating agents without projects", () => {
  const { store, path } = setup();
  const root = realpathSync(dirname(path));
  const defaults = { fullAccess: true, automatic: true };
  expect(store.locations().projects).toEqual([]);
  expect(store.access.workspace(root, dev)).toMatchObject(defaults);
  for (const capability of ["fullAccess", "automatic"] as const) {
    store.access.change({
      kind: "execution",
      agentId: dev.agentId,
      capability,
      enabled: true,
    });
  }
  store.db.exec("PRAGMA user_version=10");
  store.db.close();

  const migrated = new WorkspaceStore(path);
  try {
    expect(migrated.locations().execution.overrides).toEqual({ dev: defaults });
    for (const capability of ["fullAccess", "automatic"] as const) {
      migrated.access.change({ kind: "execution", capability, enabled: false });
    }
    expect(migrated.access.workspace(root, address)).toMatchObject({
      fullAccess: false,
      automatic: false,
    });
    expect(migrated.access.workspace(root, dev)).toMatchObject(defaults);
    migrated.access.change({
      kind: "execution",
      agentId: dev.agentId,
      capability: "fullAccess",
      enabled: null,
    });
    expect(migrated.access.workspace(root, dev).fullAccess).toBe(false);
  } finally {
    migrated.db.close();
  }
});

it("lets a project lookup follow a search without forwarding the private search results", async () => {
  const { store, project, lead, chat, provider, work, idle } = office();
  store.selectLocation(lead, address.project);
  work.change({
    type: "ticket",
    draft: { ...task, title: "Release notes", status: "backlog", project },
  });
  provider
    .mockResolvedValueOnce({
      reply: "Checking",
      tool: { name: "search_tickets", query: "", offset: 0 },
    })
    .mockResolvedValueOnce({
      reply: "Opening the folder",
      tool: { name: "use_project", project: "demo" },
    });
  const thread = store.newChat(address);
  chat.sendMessage({
    ...address,
    thread,
    id: "find",
    text: "Look for the release notes",
  });
  await idle();
  const turn = store.chat(address, thread);
  expect(turn.project).toBe(project);
  expect(turn.turns[0]?.status).toBe("complete");
  expect(provider.mock.calls[2]![0].prompt).toContain("Release notes");
  expect(provider.mock.calls[2]![0].prompt).not.toContain(
    '"tool":"search_tickets"',
  );
  chat.sendMessage({
    ...address,
    thread,
    project: turn.project,
    id: "again",
    text: "Continue",
  });
  await idle();
  expect(provider.mock.calls[3]![0].prompt).toContain("Release notes");
});
