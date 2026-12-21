import { writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { expect, it, vi } from "vitest";
import { retryMode } from "#shared/chat/conversation";
import { profileLimits } from "#shared/office/team";
import { workflowLimits } from "#shared/work/workflows";
import { privateSpace } from "#shared/workspace/locations";
import { sharedDirectory } from "../workspace/shared-files";
import { providerFor } from "../providers";
import { answerFormats } from "../providers/answer";
import { setup, task, flow, address } from "../work/work-fixture";
import { jobRequest } from "../work/job";
import type { OfficeTool } from "./registry";

const agent = { agentId: "dev", project: privateSpace("dev") };
const edit: OfficeTool = {
  name: "edit_workflow",
  id: 1,
  title: null,
  schedule: null,
  minutes: 15,
  time: null,
  steps: null,
};
const run: OfficeTool = {
  name: "control_workflow",
  id: 1,
  action: "run",
  runId: null,
};
const update = {
  name: "update_tickets",
  changes: [
    {
      key: "TASK-1",
      agentId: "lead",
      title: null,
      description: null,
      status: null,
      goal: null,
    },
  ],
} satisfies OfficeTool;
const backlog = { ...task, agentId: null, status: "backlog" };
const search: OfficeTool = { name: "search_memory", query: "", offset: 0 };
const comment: OfficeTool = {
  name: "comment_ticket",
  key: "TASK-1",
  text: "Please test.",
};
function fixture() {
  const office = setup();
  const { chat, store, provider } = office;
  const request = {
    ...agent,
    thread: store.newChat(agent),
    id: "message",
    text: "Please work on this",
  };
  function send(...tools: OfficeTool[]) {
    for (const tool of tools)
      provider.mockResolvedValueOnce({ reply: "", tool });
    chat.sendMessage(request);
  }
  const last = () => store.chat(agent, request.thread).turns.at(-1)!;
  async function pending() {
    await vi.waitFor(() => expect(chat.requests.list()).toHaveLength(1));
    return chat.requests.list()[0]!;
  }
  return { ...office, request, send, last, pending };
}

it("allows empty commentary on a real structured tool call, never on a final answer", () => {
  const response = {
    reply: "",
    workflow: null,
    memories: [],
    approvalTitle: null,
    tickets: [],
    tool: edit,
  };
  expect(answerFormats.chat.parse(response).tool).toEqual(edit);
  expect(() => answerFormats.chat.parse({ ...response, tool: null })).toThrow();
});

it("applies a teammate's edit once, returns its result, and queues one run without enabling the schedule", async () => {
  const { work, send, provider, idle, last } = fixture();
  work.change({ type: "workflow", draft: flow, enabled: false });
  send({ name: "read_workflow", id: 1 }, edit, run);
  await idle();
  expect(provider.mock.calls[2]![0].prompt).toContain('"minutes":15');
  expect(last().status).toBe("complete");
  expect(work.flows.list()).toMatchObject([
    { id: 1, minutes: 15, next: null, steps: flow.steps },
  ]);
  expect(work.runs.list()).toMatchObject([
    { trigger: "manual", status: "queued" },
  ]);
});

it("stops a repeated tool call without inserting another comment", async () => {
  const { work, send, idle, last } = fixture();
  work.change({ type: "ticket", draft: backlog });
  send(comment, comment);
  await idle();
  expect(last().status).toBe("operationFailed");
  expect(retryMode(last())).toBe("confirm");
  expect(work.tickets.get(1).activity).toMatchObject([
    { kind: "comment", authorId: "dev", text: comment.text },
  ]);
});

it("limits read loops even if the CLI never returns a final answer", async () => {
  const { provider, send, idle, last } = fixture();
  provider.mockResolvedValue({ reply: "", tool: search });
  send();
  await idle();
  expect(provider).toHaveBeenCalledTimes(9);
  expect(last().status).toBe("operationFailed");
  expect(retryMode(last())).toBe("direct");
});

it("never deletes a workflow modified while the user was reviewing the request", async () => {
  const { work, send, idle, chat, pending, last } = fixture();
  work.change({ type: "workflow", draft: flow, enabled: false });
  send({ ...run, action: "delete" });
  const request = await pending();
  expect(request.confirmation).toBe("removeFlow");
  work.change({
    type: "workflow",
    draft: { ...flow, name: "New" },
    current: work.flows.get(1),
    enabled: false,
  });
  chat.requests.decide(request.id, "once");
  await idle();
  expect(last().status).toBe("operationFailed");
  expect(work.flows.get(1).name).toBe("New");
});

it("can cancel a named run without pausing its schedule", async () => {
  const { work, send, idle } = fixture();
  work.change({ type: "workflow", draft: flow, enabled: true });
  work.change({ type: "run", current: work.flows.get(1) });
  send(
    { name: "read_workflow", id: 1 },
    { ...run, action: "cancel", runId: 1 },
  );
  await idle();
  expect(work.runs.get(1).status).toBe("stopped");
  expect(work.flows.get(1).next).toBeTypeOf("number");
});

it("hides inaccessible workflows and rejects guessed IDs", async () => {
  const { store, work, provider, idle, send, last } = fixture();
  store.addProject(address, "/restricted", "none", false);
  work.change({
    type: "workflow",
    draft: {
      ...flow,
      name: "Hidden workflow",
      steps: [{ ...flow.steps[0]!, project: "/restricted" }],
    },
    enabled: false,
  });
  send(run);
  await idle();
  expect(provider.mock.calls[0]![0].prompt).not.toContain("Hidden workflow");
  expect(work.runs.list()).toEqual([]);
  expect(last().status).toBe("operationFailed");
});

it("finds old tickets outside the prompt, then links and edits them in place", async () => {
  const { work, provider, send, idle } = fixture();
  work.change({
    type: "ticket",
    draft: { ...backlog, title: "Original case" },
  });
  for (let i = 0; i < 100; i++) work.change({ type: "ticket", draft: backlog });
  send(
    { name: "search_tickets", query: "Original case", offset: 0 },
    { name: "plan_ticket", key: "TASK-1", after: ["TASK-101"] },
    update,
  );
  await idle();
  expect(provider.mock.calls[0]![0].prompt).not.toContain("Original case");
  expect(work.tickets.get(1)).toMatchObject({
    status: "backlog",
    agentId: "lead",
    dependsOn: [101],
  });
  expect(work.tickets.count()).toBe(101);
});

it.each(["ticket", "workflow"] as const)(
  "commits %s board changes only when the assignment finishes",
  async (kind) => {
    const { work, provider, idle, dispatch } = fixture();
    work.change({ type: "ticket", draft: backlog });
    if (kind === "ticket") work.change({ type: "ticket", draft: task });
    else {
      work.change({
        type: "workflow",
        draft: { ...flow, steps: [flow.steps[1]!] },
        enabled: false,
      });
      work.change({ type: "run", current: work.flows.get(1) });
    }
    provider.mockResolvedValueOnce({
      reply: "Reassigned",
      outcome: "done",
      tool: update,
    });
    dispatch.tick();
    await idle();
    expect(work.tickets.get(1)).toMatchObject({
      agentId: "lead",
      status: "backlog",
    });
    expect(
      kind === "workflow"
        ? work.runs.get(1).status
        : work.tickets.get(2).status,
    ).toBe(kind === "workflow" ? "complete" : "done");
  },
);

it("rejects late board changes from a cancelled run and disallows unattended deletes", () => {
  const { store, work } = fixture();
  work.change({ type: "ticket", draft: backlog });
  work.change({
    type: "workflow",
    draft: { ...flow, steps: [flow.steps[1]!] },
    enabled: false,
  });
  work.change({ type: "run", current: work.flows.get(1) });
  const job = [...work.queuedJobs()][0]!;
  const request = jobRequest(job);
  store.start(request, "codex", job);
  work.change({ type: "cancel", runId: 1 });
  const current = work.tickets.get(1);
  expect(() =>
    store.finish(request, "complete", { outcome: "done" }, job, {
      changes: { kind: "update", items: [{ current, draft: task }] },
    }),
  ).toThrow();
  expect(work.tickets.get(1)).toEqual(current);
  for (const mode of ["workflow", "ticket"] as const)
    expect(() =>
      answerFormats[mode].parse({
        reply: "Delete",
        tickets: [],
        outcome: "done",
        tool: { name: "delete_tickets", keys: ["TASK-1"] },
        ...(mode === "ticket" && {
          question: null,
          askAgentId: null,
          handoffTo: null,
        }),
      }),
    ).toThrow();
});

it("updates a recalled memory without appending the model's duplicate", async () => {
  const { store, request, idle, chat, provider } = fixture();
  const source = { ...request, id: "previous" };
  store.start(source, "codex");
  store.finish(source, "complete", {
    reply: "Saved",
    memories: [{ scope: "agent", text: "Old preference" }],
  });
  const id = store.memories(request)[0]!.id;
  provider
    .mockResolvedValueOnce({ reply: "", tool: search })
    .mockResolvedValueOnce({
      reply: "",
      tool: { name: "edit_memory", id, text: "Correct" },
    })
    .mockResolvedValueOnce({
      reply: "Done",
      memories: [{ scope: "agent", text: "Old preference" }],
    });
  chat.sendMessage(request);
  await idle();
  expect(store.memories(request)).toMatchObject([{ id, text: "Correct" }]);
});

it("never reads a different agent's conversation by guessed thread ID", async () => {
  const { store, send, idle, last, provider } = fixture();
  const other = {
    ...address,
    id: "previous",
    text: "secret",
    thread: store.newChat(address),
  };
  store.start(other, "codex");
  store.finish(other, "complete", { reply: "Private reply" });
  send(
    { name: "search_history", query: "secret", offset: 0 },
    { name: "read_chat", thread: other.thread, offset: 0 },
  );
  await idle();
  expect(provider.mock.calls[1]![0].prompt).not.toContain("Private reply");
  expect(last().status).toBe("operationFailed");
});

it("keeps agent execution settings unchanged until the user actually clicks a desktop action", async () => {
  const { store, send, idle, last } = fixture();
  const before = store.locations();
  send({
    name: "desktop",
    action: "automatic",
    target: "dev",
    value: "off",
    project: "",
  });
  await idle();
  expect(last().steps.at(-1)?.desktopAction).toMatchObject({
    action: "automatic",
    value: "off",
  });
  expect(store.locations()).toEqual(before);
});

it("retrieves a saved diff and a shared document in the same conversation", async () => {
  const { store, send, path, provider, idle, last } = fixture();
  const source = {
    ...agent,
    id: "before",
    text: "Archived change",
    thread: store.newChat(agent),
  };
  store.start(source, "codex");
  store.conversations.saveReview(source.id, {
    partial: false,
    files: [
      {
        path: "test.ts",
        status: "created",
        added: 1,
        removed: 0,
        blocks: [{ kind: "addition", text: "const archived=1" }],
      },
    ],
  });
  store.finish(source, "complete", { reply: "Saved changes" });
  writeFileSync(
    join(sharedDirectory(dirname(path)), "report.md"),
    "Release 9876",
  );
  send(
    { name: "search_history", query: "Archived", offset: 0 },
    { name: "read_chat", thread: source.thread, offset: 0 },
    {
      name: "read_review",
      thread: source.thread,
      turnId: source.id,
      offset: 0,
    },
    { name: "list_shared" },
    { name: "read_shared", path: "report.md" },
  );
  await idle();
  expect(last().status).toBe("complete");
  const prompt = provider.mock.calls.at(-1)![0].prompt;
  expect(prompt).toContain("const archived=1");
  expect(prompt).toContain("Release 9876");
});

it("only applies an available model after looking it up and keeps the remaining profile", async () => {
  const { store, send, idle, changed } = fixture();
  const spy = vi.spyOn(providerFor("codex"), "readInfo").mockResolvedValue({
    version: "1",
    windows: [],
    models: [
      {
        id: "sample",
        label: "Sample",
        isDefault: true,
        supportsFast: false,
        efforts: ["low"],
        defaultEffort: "low",
      },
    ],
  });
  try {
    send(
      {
        name: "edit_agent",
        agentId: "lead",
        displayName: null,
        jobTitle: "Editor",
        instructions: null,
        avatar: "cat",
      },
      { name: "provider_info", provider: "codex" },
      {
        name: "select_model",
        agentId: "lead",
        provider: "codex",
        model: "sample",
        effort: "low",
        fast: false,
      },
    );
    await idle();
    expect(store.access.agent("lead")).toMatchObject({
      name: "lead",
      jobTitle: "Editor",
      model: { id: "sample", effort: "low" },
    });
    expect(changed).toHaveBeenCalledWith("team");
  } finally {
    spy.mockRestore();
  }
});

it("does not share another agent's private instructions in a workload query", async () => {
  const { store, provider, idle, send } = fixture();
  store.change({
    type: "editAgent",
    agentId: "lead",
    profile: {
      name: "lead",
      instructions: "confidential role",
      avatarIndex: 1,
    },
  });
  send({ name: "read_agent", agentId: "lead", includeInstructions: false });
  await idle();
  expect(provider.mock.calls[1]![0].prompt).not.toContain("confidential role");
});

it.each(["once", "deny"] as const)(
  "only spends stars after confirmation (%s)",
  async (decision) => {
    const { store, send, chat, idle, pending } = fixture();
    store.progress.earn("chat");
    const before = store.progress.read().balance;
    send({ name: "decorate", action: "buy", item: "plant" });
    const request = await pending();
    expect(request.confirmation).toBe("purchase");
    expect(store.progress.read().balance).toBe(before);
    chat.requests.decide(request.id, decision);
    await idle();
    expect(store.progress.read().owned).toEqual(
      decision === "once" ? ["plant"] : [],
    );
  },
);

it("resolves project labels per step without switching the active conversation", async () => {
  const { store, work, send, idle } = fixture();
  store.addProject(address, "/work/app", "write", false);
  work.change({ type: "workflow", draft: flow, enabled: false });
  send({
    ...edit,
    steps: [
      { ...flow.steps[0]!, project: "app" },
      { ...flow.steps[1]!, project: "@private" },
    ],
  });
  await idle();
  expect(work.flows.get(1).steps.map((step) => step.project)).toEqual([
    "/work/app",
    privateSpace("dev"),
  ]);
  expect(store.access.current("dev")).toBe(privateSpace("dev"));
});

it("requires confirmation for new board statuses and reuses the saved status in the same turn", async () => {
  const { work, send, idle, chat, pending } = fixture();
  work.change({ type: "ticket", draft: backlog });
  const statuses = [...work.statuses(), { id: "research", label: "Research" }];
  send(
    { name: "set_statuses", statuses },
    { ...update, changes: [{ ...update.changes[0]!, status: "research" }] },
  );
  const request = await pending();
  expect(request.confirmation).toBe("replaceStatuses");
  chat.requests.decide(request.id, "once");
  await idle();
  expect(work.tickets.get(1).status).toBe("research");
});

it("preserves a corrected memory if the original delete request is still on screen", async () => {
  const { store, request, idle, chat, send, pending, last } = fixture();
  const source = { ...request, id: "previous" };
  store.start(source, "codex");
  store.finish(source, "complete", {
    reply: "Saved",
    memories: [{ scope: "agent", text: "Old preference" }],
  });
  const id = store.memories(request)[0]!.id;
  send(search, { name: "edit_memory", id, text: null });
  const prompt = await pending();
  expect(prompt.confirmation).toBe("removeMemory");
  store.updateMemory(request, id, "New preference");
  chat.requests.decide(prompt.id, "once");
  await idle();
  expect(last().status).toBe("operationFailed");
  expect(store.memories(request)).toMatchObject([
    { id, text: "New preference" },
  ]);
});

it("rejects ambiguous project labels without replacing any steps", async () => {
  const { work, store, send, last, idle } = fixture();
  store.addProject(address, "/first/app", "write", false);
  store.addProject(address, "/second/app", "write", false);
  work.change({ type: "workflow", draft: flow, enabled: false });
  const before = work.flows.get(1);
  send({ ...edit, steps: [{ ...flow.steps[0]!, project: "app" }] });
  await idle();
  expect(last().status).toBe("operationFailed");
  expect(work.flows.get(1)).toEqual(before);
});

it("posts a worker's report once while allowing notes on other tickets", async () => {
  const { provider, work, dispatch, idle } = setup();
  work.change({ type: "ticket", draft: task });
  work.change({ type: "ticket", draft: backlog });
  provider
    .mockResolvedValueOnce({ reply: "", tool: comment })
    .mockResolvedValueOnce({ reply: "", tool: { ...comment, key: "TASK-2" } })
    .mockResolvedValueOnce({
      reply: "Report in Shared/summary.md",
      outcome: "done",
    });
  dispatch.tick();
  await idle();
  expect(work.tickets.get(1).activity).toMatchObject([
    { kind: "result", text: "Report in Shared/summary.md" },
  ]);
  expect(work.tickets.get(2).activity).toMatchObject([
    { kind: "comment", authorId: "dev", text: comment.text },
  ]);
});

it("keeps the assigned worker's report after Shared changes, including a repeated delivery", async () => {
  const { work, provider, path, dispatch, idle, store } = setup();
  const file = join(sharedDirectory(dirname(path)), "results.md");
  writeFileSync(file, "Original report");
  const tool = {
    name: "attach_files",
    key: "TASK-1",
    paths: ["results.md"],
  } as const;
  provider
    .mockResolvedValueOnce({
      reply: "",
      tool: { ...tool, paths: ["results.md"] },
    })
    .mockResolvedValueOnce({
      reply: "",
      tool: { ...tool, paths: ["Shared/results.md"] },
    })
    .mockResolvedValueOnce({ reply: "Report attached.", outcome: "done" });
  dispatch.change({ type: "ticket", draft: task });
  await idle();
  writeFileSync(file, "Changed report");
  expect(work.tickets.get(1)).toMatchObject({
    status: "done",
    files: [{ name: "results.md" }],
  });
  expect(
    store.db
      .prepare(
        "SELECT CAST(content AS TEXT) AS body FROM ticket_files WHERE ticket=1",
      )
      .all(),
  ).toEqual([{ body: "Original report" }]);
});

it("rejects an earlier deletion after an agent adds a file to an unlocked ticket", async () => {
  const { work, path, send, idle, store } = fixture();
  work.change({ type: "ticket", draft: backlog });
  const current = work.tickets.get(1);
  writeFileSync(join(sharedDirectory(dirname(path)), "report.md"), "Report");
  send({ name: "attach_files", key: "TASK-1", paths: ["report.md"] });
  await idle();
  expect(() =>
    work.change({ type: "deleteTicket", current, position: 0 }),
  ).toThrow("Stale change");
  expect(work.tickets.get(1).files).toMatchObject([{ name: "report.md" }]);
  expect(
    store.db
      .prepare(
        "SELECT CAST(content AS TEXT) AS body FROM ticket_files WHERE ticket=1",
      )
      .get(),
  ).toEqual({ body: "Report" });
});

it("rejects a batch with a path outside Shared without attaching the first file", async () => {
  const { work, path, send, idle, store } = fixture();
  work.change({ type: "ticket", draft: backlog });
  writeFileSync(join(sharedDirectory(dirname(path)), "report.md"), "Report");
  send({
    name: "attach_files",
    key: "TASK-1",
    paths: ["report.md", "../test.db"],
  });
  await idle();
  expect(work.tickets.get(1).files).toBeUndefined();
  expect(store.db.prepare("SELECT id FROM ticket_files").all()).toEqual([]);
});

const updateProfile = (length: number) =>
  ({
    name: "edit_agent",
    agentId: "dev",
    displayName: null,
    instructions: "a".repeat(length),
    jobTitle: null,
    avatar: null,
  }) satisfies OfficeTool;

it("repairs overlong instructions in the same turn without repeating an earlier write or asking about rejected text", async () => {
  const { work, store, send, pending, chat, provider, idle, last } = fixture();
  work.change({ type: "workflow", draft: flow, enabled: false });
  const limit = profileLimits.instructions;
  send(edit, updateProfile(limit + 1), updateProfile(limit));
  const confirmation = await pending();
  expect(provider).toHaveBeenCalledTimes(3);
  const correction = JSON.parse(
    provider.mock.calls[2]![0].prompt.split("\n").at(-1)!,
  ) as { toolResults: { result: unknown }[] };
  expect(correction.toolResults.at(-1)?.result).toEqual({
    error: {
      code: "too_long",
      field: "instructions",
      limit,
      actual: limit + 1,
    },
  });
  expect(confirmation.confirmation).toBe("editInstructions");
  chat.requests.decide(confirmation.id, "once");
  await idle();
  expect(last().status).toBe("complete");
  expect(work.flows.get(1)).toMatchObject({ minutes: 15, version: 2 });
  expect(store.access.agent("dev").instructions).toHaveLength(limit);
});

it("resolves an absent diff in this thread without ending the conversation", async () => {
  const { store, send, provider, request, idle, last } = fixture();
  const original = { ...request, id: "no-changes" };
  store.start(original, "codex");
  store.finish(original, "complete", { reply: "Just advice" });
  send({
    name: "read_review",
    thread: request.thread,
    turnId: original.id,
    offset: 0,
  });
  await idle();
  expect(last().status).toBe("complete");
  expect(provider.mock.calls[1]![0].prompt).toContain('"available":false');
});

it("leaves safe receipts for a follow-up when an invalid operation interrupted a successful workflow edit", async () => {
  const { work, send, chat, request, provider, idle, last } = fixture();
  work.change({ type: "workflow", draft: flow, enabled: false });
  send(edit, {
    name: "edit_memory",
    id: 202,
    text: "Unconfirmed private note",
  });
  await idle();
  expect(last().status).toBe("operationFailed");
  chat.sendMessage({ ...request, id: "resume", text: "Continue" });
  await idle();
  const prompt = provider.mock.calls.at(-1)![0].prompt;
  expect(prompt).not.toContain("Unconfirmed private note");
  const context = JSON.parse(prompt.split("\n").at(-1)!) as {
    previousActions: unknown;
  };
  expect(context.previousActions).toEqual([
    { kind: "saved", detail: "Daily · edit workflow" },
    { kind: "toolError", detail: "edit memory" },
  ]);
  expect(work.flows.get(1).version).toBe(2);
});

it("keeps a streamed tool preface as activity until the final response replaces the preview", async () => {
  const { provider, send, idle, last } = fixture();
  provider
    .mockImplementationOnce(({ onReply }) => {
      onReply?.("Checking the team");
      expect(last().reply).toBe("Checking the team");
      return Promise.resolve({ reply: "Checking the team", tool: search });
    })
    .mockImplementationOnce(() => {
      expect(last().reply).toBe("");
      expect(last().steps[0]).toMatchObject({
        kind: "comment",
        detail: "Checking the team",
      });
      return Promise.resolve({ reply: "Found the answer" });
    });
  send();
  await idle();
  expect(last()).toMatchObject({
    status: "complete",
    reply: "Found the answer",
  });
  expect(last().steps.filter((s) => s.kind === "comment")).toHaveLength(1);
});

it("lets an agent shorten a rejected workflow prompt before saving the edit once", async () => {
  const { work, send, provider, idle, last } = fixture();
  work.change({ type: "workflow", draft: flow, enabled: false });
  const updateStep = (prompt: string) => ({
    ...edit,
    steps: [{ ...flow.steps[0]!, project: "@private", prompt }],
  });
  send(
    updateStep("x".repeat(workflowLimits.prompt + 1)),
    updateStep("Review the weekly changes"),
  );
  await idle();
  expect(provider.mock.calls[1]![0].prompt).toContain(
    '"field":"steps[0].prompt"',
  );
  expect(last().status).toBe("complete");
  expect(work.flows.get(1)).toMatchObject({
    version: 2,
    steps: [{ prompt: "Review the weekly changes" }],
  });
});

it("limits repeated invalid profile attempts without opening a confirmation", async () => {
  const { send, provider, chat, idle, last } = fixture();
  provider.mockResolvedValue({
    reply: "",
    tool: updateProfile(profileLimits.instructions + 1),
  });
  send();
  await idle();
  expect(provider).toHaveBeenCalledTimes(9);
  expect(last().status).toBe("operationFailed");
  expect(chat.requests.list()).toEqual([]);
});
