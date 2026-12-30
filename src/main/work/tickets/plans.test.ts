import { mkdirSync, realpathSync } from "node:fs";
import { dirname, join } from "node:path";
import { expect, it } from "vitest";
import { WorkspaceStore } from "../../db/workspace-store";
import { jobRequest, ticketJob } from "../job";
import { setup, task, address } from "../work-fixture";

const qa = { ...task, title: "Verify", agentId: "lead", dependsOn: [1] };
const done = { reply: "Ready", outcome: "done" } as const;

it("starts a join only after every input succeeds, including after a retry, and keeps backlog parked", async () => {
  const { work, provider, dispatch, idle, store } = setup();
  for (const draft of [
    task,
    { ...task, title: "Docs" },
    { ...qa, description: "Verify TASK-1", dependsOn: [1, 2] },
    { ...qa, status: "backlog" },
  ])
    work.change({ type: "ticket", draft });
  provider.mockRejectedValueOnce(new Error("offline")).mockResolvedValue(done);
  dispatch.tick();
  await idle();
  dispatch.tick();
  await idle();
  expect(work.tickets.get(1).status).toBe("blocked");
  expect(work.board().tickets.find((t) => t.id === 3)?.status).toBe("waiting");
  const stale = ticketJob(work.tickets.get(3), store.access);
  expect(() => store.start(jobRequest(stale), "codex", stale)).toThrow(
    "Stale ticket",
  );
  expect([...work.queuedJobs()]).toHaveLength(0);
  dispatch.change({
    type: "ticket",
    current: work.tickets.get(1),
    draft: task,
  });
  await idle();
  dispatch.tick();
  dispatch.tick();
  await idle();
  expect(work.tickets.get(3).status).toBe("done");
  expect(work.tickets.get(4).status).toBe("backlog");
  expect(provider).toHaveBeenCalledTimes(4);
  const prompt = provider.mock.calls.at(-1)![0].prompt;
  const context: unknown = JSON.parse(prompt.split("\n").at(-1)!);
  expect(context).toMatchObject({
    work: {
      details: [{ key: "TASK-3" }, { key: "TASK-1" }],
      inputs: [
        { id: 1, result: "Ready" },
        { id: 2, result: "Ready" },
      ],
    },
  });
  expect(context).toHaveProperty(
    "work.details.1.activity",
    expect.arrayContaining([
      expect.objectContaining({
        kind: "result",
        authorId: "dev",
        resultOf: "TASK-1",
      }),
    ]),
  );
  // Each prerequisite keeps its own result, even if the texts are identical.
  expect(prompt.split('"Ready"')).toHaveLength(3);
  expect(work.tickets.get(1).activity?.at(-1)?.text).toBe("Ready");
});

it("rejects cycles, unknown or duplicate inputs and cross-project edits atomically", () => {
  const { work, store } = setup();
  for (const draft of [task, qa, { ...qa, dependsOn: [2] }])
    work.change({ type: "ticket", draft });
  const current = work.tickets.get(1);
  for (const dependsOn of [[1], [3], [333], [2, 2]]) {
    expect(() =>
      work.change({ type: "ticket", current, draft: { ...task, dependsOn } }),
    ).toThrow();
  }
  store.addProject(address, "/project", "write", false);
  expect(() =>
    work.change({
      type: "ticket",
      current,
      draft: { ...task, project: "/project" },
    }),
  ).toThrow();
  expect(() =>
    work.change({ type: "ticket", draft: { ...qa, project: "/project" } }),
  ).toThrow();
  expect(work.tickets.get(1)).toEqual(current);
  const request = {
    ...address,
    id: "bad-plan",
    text: "Plan",
    thread: store.newChat(address),
  };
  store.start(request, "codex");
  expect(() =>
    store.finish(request, "complete", {
      tickets: [task, { ...task, after: ["step-3"] }],
    }),
  ).toThrow();
  expect(work.tickets.count()).toBe(3);
});

it("delivers a persisted report once, routes follow-ups to the original plan and discards duplicate completion", () => {
  const { store, work, path } = setup();
  const origin = {
    ...address,
    id: "original",
    thread: store.newChat(address),
    text: "Audit",
  };
  store.start(origin, "codex");
  store.finish(origin, "complete", {
    reply: "Assigned",
    tickets: [{ ...task, backlog: false }],
  });
  const first = [...work.queuedJobs()][0]!;
  const request = jobRequest(first);
  store.start(request, "codex", first);
  store.finish(request, "complete", done, first);
  store.db.close();
  const reopened = new WorkspaceStore(path);
  try {
    const [report] = reopened.work.queuedJobs();
    expect(report?.kind).toBe("report");
    const notice = jobRequest(report!);
    reopened.start(notice, "codex", report);
    expect([...reopened.work.queuedJobs()]).toHaveLength(0);
    const result = {
      reply: "Found one issue",
      tickets: [{ ...task, title: "Fix", backlog: false }],
    };
    expect(() =>
      reopened.finish(
        notice,
        "complete",
        {
          ...result,
          tickets: [{ ...task, goal: "Forbidden", backlog: false }],
        },
        report,
      ),
    ).toThrow();
    expect(reopened.work.tickets.goals()).toEqual([]);
    expect(reopened.work.tickets.count()).toBe(1);
    reopened.finish(notice, "complete", result, report);
    reopened.finish(notice, "complete", result, report);
    expect(reopened.work.tickets.count()).toBe(2);
    expect(reopened.work.tickets.get(2)).toMatchObject({
      source: origin.id,
      followUpOf: 1,
      status: "backlog",
    });
    expect(reopened.work.tickets.get(1).report).toEqual({
      state: "sent",
      text: result.reply,
    });
    expect(reopened.conversations.history(1).map((c) => c.thread)).toEqual([
      request.thread,
      origin.thread,
    ]);
    expect(reopened.conversations.history().map((c) => c.thread)).not.toContain(
      notice.thread,
    );
  } finally {
    reopened.db.close();
  }
});

it("never replays an interrupted report or reuses its result in a new project", () => {
  const { work, store, path } = setup();
  const origin = {
    ...address,
    id: "origin",
    thread: store.newChat(address),
    text: "Delegate",
  };
  store.start(origin, "codex");
  store.finish(origin, "complete", { tickets: [{ ...task, backlog: false }] });
  const [worker] = work.queuedJobs();
  const request = jobRequest(worker!);
  store.start(request, "codex", worker);
  store.finish(request, "complete", done, worker);
  const [report] = work.queuedJobs();
  store.start(jobRequest(report!), "codex", report);
  store.db.close();

  const reopened = new WorkspaceStore(path);
  try {
    const current = reopened.work.tickets.get(1);
    expect(current).toMatchObject({
      status: "done",
      report: { state: "failed", reason: "interrupted" },
    });
    expect(current.activity).toMatchObject([
      { kind: "result", text: done.reply },
    ]);
    expect([...reopened.work.queuedJobs()]).toHaveLength(0);
    reopened.addProject(address, "/project", "write", false);
    reopened.work.change({
      type: "ticket",
      current,
      draft: { ...task, project: "/project" },
    });
    expect(reopened.work.tickets.get(1)).toMatchObject({
      chat: null,
      resultTurn: null,
      note: "",
      report: null,
    });
  } finally {
    reopened.db.close();
  }
});

it("lets the user retry a failed report without repeating the original ticket or sending to an unauthorized recipient", async () => {
  const { store, work, provider, dispatch, idle, path } = setup();
  const project = join(realpathSync(dirname(path)), "demo");
  mkdirSync(project);
  store.addProject(address, project);
  provider
    .mockResolvedValueOnce(done)
    .mockResolvedValueOnce({ reply: "Reviewed" });
  const sender = { ...address, project };
  const origin = {
    ...sender,
    id: "origin",
    thread: store.newChat(sender),
    text: "Delegate",
  };
  store.start(origin, "codex");
  store.finish(origin, "complete", { tickets: [{ ...task, backlog: false }] });
  dispatch.tick();
  await idle();
  const grant = { kind: "agent", project, agentId: "lead" } as const;
  store.access.change({ ...grant, level: "none" });
  dispatch.tick();
  const current = work.tickets.get(1);
  expect(current).toMatchObject({
    status: "done",
    report: { state: "failed", reason: "access" },
  });
  expect(provider).toHaveBeenCalledTimes(1);
  store.access.change({ ...grant, level: null });
  dispatch.change({ type: "retryReport", current });
  expect(() => work.change({ type: "retryReport", current })).toThrow();
  await idle();
  expect(work.tickets.get(1).report?.state).toBe("sent");
  expect(provider.mock.calls[1]![0].workspace).toMatchObject({
    readOnly: true,
    fullAccess: false,
  });
});

it("keeps one result comment and lets dependent work finish across a report retry", () => {
  const { store, work } = setup();
  const origin = {
    ...address,
    id: "delegate",
    thread: store.newChat(address),
    text: "Verify",
  };
  store.start(origin, "codex");
  store.finish(origin, "complete", { tickets: [{ ...task, backlog: false }] });
  const [worker] = work.queuedJobs();
  const request = jobRequest(worker!);
  store.start(request, "codex", worker);
  const reply = "Checked RC-22. [Report](Shared/check.md)";
  store.finish(request, "complete", { ...done, reply }, worker);
  const [report] = work.queuedJobs();
  const notice = jobRequest(report!);
  store.start(notice, "codex", report);
  store.finish(notice, "login", {}, report);
  const failed = work.tickets.get(1);
  expect(failed.report).toEqual({ state: "failed", reason: "login" });
  work.change({ type: "ticket", draft: { ...qa, agentId: "dev" } });
  const [dependent] = work.queuedJobs();
  const review = jobRequest(dependent!);
  store.start(review, "codex", dependent);
  work.change({ type: "retryReport", current: failed });
  const [retry] = work.queuedJobs();
  expect(retry?.kind).toBe("report");
  const second = jobRequest(retry!);
  store.start(second, "codex", retry);
  store.finish(second, "complete", { reply: "Received" }, retry);
  const delivered = work.tickets.get(1);
  expect(delivered.resultTurn).toBe(request.id);
  expect(delivered.report?.state).toBe("sent");
  work.change({
    type: "comment",
    current: delivered,
    position: 1,
    text: "Thanks!",
  });
  store.finish(review, "complete", done, dependent);
  expect(work.tickets.get(2).status).toBe("done");
  expect(work.tickets.get(1).activity).toMatchObject([
    { kind: "result", authorId: "dev", text: reply },
    { kind: "comment", authorId: null, text: "Thanks!" },
  ]);
  expect([...work.queuedJobs()]).toHaveLength(0);
});

it("blocks a late result if its input is edited while the check is running", () => {
  const { store, work } = setup();
  work.change({ type: "ticket", draft: task });
  work.change({ type: "ticket", draft: qa });
  const [build] = work.queuedJobs();
  const request = jobRequest(build!);
  store.start(request, "codex", build);
  store.finish(request, "complete", done, build);

  const [check] = work.queuedJobs();
  const review = jobRequest(check!);
  store.start(review, "codex", check);
  work.change({
    type: "ticket",
    current: work.tickets.get(1),
    draft: { ...task, status: "done", description: "Test RC-2 instead" },
  });
  store.finish(review, "complete", { ...done, reply: "RC-1 opened" }, check);

  const ticket = work.board().tickets.find((item) => item.id === 2);
  expect(ticket).toMatchObject({
    status: "blocked",
    recovery: { reason: "inputs" },
    resultTurn: null,
  });
  expect(
    ticket?.activity?.some((entry) => entry.kind === "result"),
  ).toBeFalsy();
  expect([...work.queuedJobs()]).toHaveLength(0);
});

it("records completion when creating a Done ticket and clears it on reopening", () => {
  const { work } = setup();
  const draft = { ...task, status: "done" };
  work.change({ type: "ticket", draft });
  const created = work.tickets.get(1);
  expect(created.completedAt).toBeTypeOf("number");

  work.change({
    type: "ticket",
    current: created,
    draft: { ...task, status: "backlog" },
  });
  expect(work.tickets.get(1).completedAt).toBeUndefined();
});

it("orders forward references and keeps independent work available", async () => {
  const { store, work, chat, idle, provider } = setup();
  const thread = store.newChat(address);
  provider.mockResolvedValueOnce({
    reply: "Planned",
    tickets: [
      { ...task, title: "Review", after: ["step-3"], backlog: false },
      { ...task, title: "Independent", backlog: false },
      { ...task, title: "Prepare", backlog: false },
    ],
  });
  chat.sendMessage({
    ...address,
    thread,
    text: "Launch the plan",
    id: "origin",
  });
  await idle();
  const { tickets, goals } = work.board();
  const prepare = tickets.find((t) => t.title === "Prepare")!;
  expect(goals).toEqual([]);
  expect(store.conversations.history(prepare.id)).toMatchObject([
    { thread, isPlan: true },
  ]);
  expect(tickets.find((t) => t.title === "Review")).toMatchObject({
    dependsOn: [prepare.id],
    status: "waiting",
  });
  expect([...work.queuedJobs()]).toHaveLength(2);
  expect(provider).toHaveBeenCalledTimes(1);
});

it.each(["valid", "cycle", "missing entry", "new task link"])(
  "repairs only dependency edges in a single isolated attempt (%s)",
  async (variant) => {
    const { store, work, chat, idle, provider } = setup();
    const thread = store.newChat(address);
    const a = {
      title: "Build",
      description: "Implement",
      agentId: "dev",
      backlog: true,
      after: ["step-2"],
    };
    const b = { ...a, title: "Verify", after: ["step-1"] };
    const proposal = { reply: "Plan", tickets: [a, b] };
    provider.mockResolvedValueOnce(proposal).mockResolvedValueOnce({
      reply: "Fixed",
      dependencies:
        variant === "missing entry"
          ? []
          : [
              variant === "cycle"
                ? ["step-2"]
                : variant === "new task link"
                  ? ["TASK-1"]
                  : [],
              ["step-1"],
            ],
    });
    chat.sendMessage({ ...address, thread, text: "Plan it", id: "plan" });
    await idle();
    expect(provider).toHaveBeenCalledTimes(2);
    const repair = provider.mock.calls[1]![0];
    expect(repair.workspace).toMatchObject({
      consultation: true,
      fullAccess: false,
    });
    expect(repair.sessionId).toBeUndefined();
    expect(repair.prompt).not.toContain("Plan it");
    expect(work.tickets.count()).toBe(variant === "valid" ? 2 : 0);
    expect(store.chat(address, thread).turns.at(-1)?.status).toBe(
      variant === "valid" ? "complete" : "resultRejected",
    );
    if (variant === "valid") expect(work.tickets.get(2).dependsOn).toEqual([1]);
  },
);

it("shares owner guidance on the plan with the next worker and its planning conversation, excluding peer comments", async () => {
  const { store, work, chat, idle, provider, dispatch } = setup();
  const thread = store.newChat(address);
  const request = { ...address, id: "origin", thread, text: "Launch the plan" };
  store.start(request, "codex");
  store.finish(request, "complete", {
    reply: "Saved",
    tickets: [
      { ...task, backlog: true },
      { ...task, title: "Apply", backlog: false },
    ],
  });
  const first = work.tickets.get(1);
  work.change({
    type: "comment",
    current: first,
    position: 0,
    text: "Use teal",
  });
  work.change(
    { type: "comment", current: first, position: 1, text: "Peer note" },
    Date.now(),
    "dev",
  );
  provider.mockResolvedValue(done);
  dispatch.tick();
  await idle();
  chat.sendMessage({ ...address, thread, text: "Progress?", id: "follow" });
  await idle();
  expect(provider).toHaveBeenCalledTimes(2);
  const [worker, planner] = provider.mock.calls.map(([turn]): unknown =>
    JSON.parse(turn.prompt.split("\n").at(-1)!),
  );
  for (const context of [worker, planner]) {
    expect(context).toMatchObject({
      work: { guidance: [{ text: "Use teal", key: "TASK-1" }] },
    });
  }
  // The worker has no board index. The planner needs the pending description
  // to apply the correction even when the ticket is already in the index.
  expect(worker).toMatchObject({
    work: {
      planTickets: [{ key: "TASK-1", title: task.title }, { key: "TASK-2" }],
      details: [{ key: "TASK-2", title: "Apply" }],
    },
  });
  expect(worker).not.toHaveProperty("work.planTickets.1.title");
  expect(planner).toHaveProperty("work.planTickets", [
    { key: "TASK-1", description: task.description },
    { key: "TASK-2" },
  ]);
  expect(
    store.conversations.history().find((row) => row.agentId === "dev")
      ?.planThread,
  ).toBe(thread);
});

it("never drops an unrelated prerequisite or repeats a completed tool when repairing a plan", async () => {
  const { store, work, chat, idle, provider } = setup();
  work.change({ type: "ticket", draft: { ...task, status: "backlog" } });
  const thread = store.newChat(address);
  provider
    .mockResolvedValueOnce({
      reply: "",
      tool: { name: "comment_ticket", key: "TASK-1", text: "Reviewed" },
    })
    .mockResolvedValueOnce({
      reply: "Planned",
      tickets: [
        { ...task, after: [] },
        { ...task, after: ["step-1"] },
        { ...task, after: ["step-8"] },
      ],
    })
    .mockResolvedValueOnce({
      reply: "Fixed",
      dependencies: [[], [], ["step-2"]],
    });
  chat.sendMessage({
    ...address,
    thread,
    text: "Leave a note and plan",
    id: "draft",
  });
  await idle();
  expect(provider).toHaveBeenCalledTimes(3);
  expect(work.tickets.count()).toBe(1);
  expect(work.tickets.get(1).activity).toMatchObject([{ text: "Reviewed" }]);
  expect(store.chat(address, thread).turns.at(-1)?.status).toBe(
    "resultRejected",
  );
});
