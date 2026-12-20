import { realpathSync } from "node:fs";
import { dirname } from "node:path";
import { expect, it } from "vitest";
import { ticketLimits } from "#shared/work/tickets";
import { privateSpace } from "#shared/workspace/locations";
import { WorkspaceStore } from "../../db/workspace-store";
import { jobRequest } from "../job";
import { address, setup, task } from "../work-fixture";

const handoff = {
  reply: "Check Shared/changes.md",
  handoffTo: "lead",
  outcome: "handoff",
} as const;

it("keeps a note posted during work without invalidating the handoff or duplicating delivery", async () => {
  const { store, work, dispatch, provider, idle } = setup();
  work.change({ type: "ticket", draft: task });
  const [job] = work.queuedJobs();
  const request = jobRequest(job!);
  store.start(request, "codex", job);
  const comment = {
    type: "comment",
    current: work.tickets.get(1),
    position: 0,
    text: "@dev Remember the deadline",
  } as const;
  expect(() => work.change({ ...comment, text: " " })).toThrow();
  work.change(comment);
  expect(() => work.change(comment)).toThrow();
  store.finish(request, "complete", handoff, job);
  store.finish(request, "complete", handoff, job);
  expect(() => work.change({ ...comment, position: 2 })).toThrow();
  expect(work.tickets.get(1)).toMatchObject({
    agentId: "lead",
    project: privateSpace("lead"),
    chat: null,
    status: "todo",
    activity: [
      { authorId: null, text: comment.text },
      { authorId: "dev", toId: "lead", text: handoff.reply },
    ],
  });
  provider.mockResolvedValueOnce({ reply: "Verified", outcome: "done" });
  dispatch.tick();
  await idle();
  const input = provider.mock.calls[0]![0];
  expect(input.prompt).toContain(comment.text);
  expect(input.prompt).toContain(handoff.reply);
  expect(store.conversations.history(1)).toMatchObject([
    work.tickets.get(1).chat,
    {
      thread: request.thread,
      agentId: request.agentId,
      project: request.project,
    },
  ]);
  expect(work.tickets.get(1).status).toBe("done");
  expect(work.tickets.count()).toBe(1);
});

it("returns to the original worker thread after a handoff without merging manual chats", () => {
  const { store, work } = setup();
  work.change({ type: "ticket", draft: task });
  function start() {
    const [job] = work.queuedJobs();
    const request = jobRequest(job!);
    store.start(request, "codex", job);
    return { job, request };
  }

  const first = start();
  store.finish(first.request, "complete", handoff, first.job);
  const review = start();
  store.finish(
    review.request,
    "complete",
    {
      ...handoff,
      reply: "Please fix the title",
      handoffTo: "dev",
    },
    review.job,
  );
  const retry = start();
  expect(retry.request.thread).toBe(first.request.thread);
  expect(retry.request.text).toBe("");
  store.finish(retry.request, "failed", {}, retry.job);
  expect(
    store.conversations.transcript(first.request).turns.map((turn) => turn.id),
  ).toEqual([first.request.id, retry.request.id]);
  const linked = {
    ...address,
    thread: store.newChat(address),
    text: "See attachment",
    ticketIds: [1],
  };
  for (const id of ["one", "two"]) {
    const message = { ...linked, id };
    store.start(message, "codex");
    store.finish(message, "complete", { reply: id });
  }

  expect(store.conversations.history(1)).toMatchObject([
    {
      thread: retry.request.thread,
      agentId: "dev",
      last: { status: "failed" },
    },
    { thread: review.request.thread, agentId: "lead" },
    { thread: linked.thread, last: { preview: "two" } },
  ]);
  expect(store.conversations.history(2)).toEqual([]);
});

it("rejects a deletion confirmed before a new comment and accepts a fresh confirmation", () => {
  const { work } = setup();
  work.change({ type: "ticket", draft: { ...task, status: "backlog" } });
  const current = work.tickets.get(1);
  const remove = { type: "deleteTicket", current, position: 0 } as const;
  work.change({
    type: "comment",
    current,
    position: 0,
    text: "Keep for review",
  });
  expect(() => work.change(remove)).toThrow();
  expect(work.tickets.get(1).activity?.at(-1)?.text).toBe("Keep for review");
  work.change({ ...remove, position: 1 });
  expect(() => work.change({ ...remove, position: 1 })).toThrow();
  expect(work.tickets.count()).toBe(0);
});

it("does not grant folder access, switch projects or wake the recipient when a handoff is denied", () => {
  const { store, work } = setup();
  const project = "/restricted";
  store.addProject(address, project, "write", false);
  store.access.change({
    kind: "agent",
    agentId: "lead",
    project,
    level: "none",
  });
  work.change({ type: "ticket", draft: { ...task, project } });
  const [job] = work.queuedJobs();
  const request = jobRequest(job!);
  store.start(request, "codex", job);
  store.finish(request, "complete", handoff, job);
  expect(work.tickets.get(1)).toMatchObject({
    status: "blocked",
    agentId: "dev",
    project,
    activity: [{ kind: "denied", toId: "lead" }],
  });
  expect(store.access.canUse({ ...address, project })).toBe(false);
  expect([...work.queuedJobs()]).toHaveLength(0);
});

it("ignores a late handoff after the user pauses the ticket", () => {
  const { store, work } = setup();
  work.change({ type: "ticket", draft: task });
  const [job] = work.queuedJobs();
  const request = jobRequest(job!);
  store.start(request, "codex", job);
  const pause = { type: "pauseTicket", current: work.tickets.get(1) } as const;
  expect(work.change(pause)).toBe(request.thread);
  expect(() => work.change(pause)).toThrow();
  store.finish(request, "complete", handoff, job);
  expect(work.tickets.get(1)).toMatchObject({
    status: "blocked",
    agentId: "dev",
    activity: [{ kind: "pause", authorId: null }],
  });
  expect([...work.queuedJobs()]).toHaveLength(0);
});

it("halts a ping-pong and lets the user restart deliberately", () => {
  const { store, work } = setup();
  work.change({ type: "ticket", draft: task });
  for (let n = 0; n <= ticketLimits.handoffs; n++) {
    const [job] = work.queuedJobs();
    const request = jobRequest(job!);
    store.start(request, "codex", job);
    store.finish(
      request,
      "complete",
      { ...handoff, handoffTo: request.agentId === "dev" ? "lead" : "dev" },
      job,
    );
  }
  expect([...work.queuedJobs()]).toHaveLength(0);
  const current = work.tickets.get(1);
  expect(current.status).toBe("blocked");
  expect(current.activity?.at(-1)?.kind).toBe("pause");
  work.change({ type: "ticket", current, draft: task });
  expect([...work.queuedJobs()]).toHaveLength(1);
});

it.each([
  { handoffTo: "dev" },
  { handoffTo: "unknown" },
  { handoffTo: null },
  { tickets: [task] },
])(
  "blocks malformed transfers without creating child tickets %o",
  async (invalid) => {
    const { work, provider, dispatch, idle } = setup();
    provider.mockResolvedValueOnce({ ...handoff, ...invalid });
    dispatch.change({ type: "ticket", draft: task });
    await idle();
    expect(work.tickets.count()).toBe(1);
    expect(work.tickets.get(1)).toMatchObject({
      status: "blocked",
      agentId: "dev",
    });
  },
);

it("restores the worker on an existing pending consultation without rerouting a previous report", () => {
  const { store, work, path } = setup();
  const origin = {
    ...address,
    thread: store.newChat(address),
    id: "plan",
    text: "Delegate",
  };
  store.start(origin, "codex");
  store.finish(origin, "complete", { tickets: [task, task] });
  store.db.exec(`PRAGMA user_version=7;
    UPDATE tickets SET data=json_set(data,'$.status','consulting','$.agentId','lead',
      '$.questions',json('[{"id":1,"agentId":"dev","text":"When?","suggestions":[],"reply":null,"consultation":{"agentId":"lead"}}]'))
      WHERE id=1;
    UPDATE tickets SET data=json_set(data,'$.status','done','$.reportToId','someoneElse',
      '$.report',json('{"state":"queued"}')) WHERE id=2;`);
  expect(work.tickets.count()).toBe(2);
  store.db.close();
  const reopened = new WorkspaceStore(path);
  try {
    expect(reopened.work.tickets.get(1)).toMatchObject({
      agentId: "dev",
      creatorId: "lead",
      status: "consulting",
    });
    expect(
      [...reopened.work.queuedJobs()].map((j) => [j.kind, j.agentId]),
    ).toEqual([["consultation", "lead"]]);
    expect(reopened.work.tickets.get(2).report).toBeUndefined();
  } finally {
    reopened.db.close();
  }
});

it("removes obsolete test metadata without changing the order, authors or links of existing comments", () => {
  const { store, work, path } = setup();
  work.change({ type: "ticket", draft: { ...task, status: "done" } });
  const ticket = work.tickets.get(1);
  const activity = [
    { kind: "handoff", at: 1, authorId: "lead", toId: "dev", text: "Retest" },
    {
      kind: "result",
      at: 2,
      authorId: "dev",
      text: "RC-1 · [Report](Shared/report.md)",
    },
    { kind: "comment", at: 3, authorId: null, text: "Thanks!" },
  ];
  store.db.exec("PRAGMA user_version=9");
  store.db.prepare("UPDATE tickets SET data=? WHERE id=1").run(
    JSON.stringify({
      ...ticket,
      workVersion: 2,
      activity: activity.map((entry) =>
        entry.kind === "comment"
          ? entry
          : { ...entry, verification: { revision: "RC-1" } },
      ),
    }),
  );
  store.db.close();
  const reopened = new WorkspaceStore(path);
  try {
    expect(reopened.work.tickets.get(1)).toEqual({ ...ticket, activity });
    expect([...reopened.work.queuedJobs()]).toHaveLength(0);
  } finally {
    reopened.db.close();
  }
});

it.each([10, 11])(
  "opens a version %i board with a double-encoded handoff history and accepts the next comment",
  (version) => {
    const { store, work, path } = setup();
    work.change({ type: "ticket", draft: task });
    for (const answer of [
      handoff,
      { reply: "Reviewed.", outcome: "done" },
    ] as const) {
      const [job] = work.queuedJobs();
      const request = jobRequest(job!);
      store.start(request, "codex", job);
      store.finish(request, "complete", answer, job);
    }
    work.change({ type: "ticket", draft: { ...task, status: "backlog" } });
    const before = work.board().tickets;
    const done = work.tickets.get(1);
    expect(done.activity?.map((entry) => entry.kind)).toEqual([
      "handoff",
      "result",
    ]);
    store.db
      .prepare(
        "UPDATE tickets SET data=json_set(data,'$.activity',?) WHERE id=1",
      )
      .run(JSON.stringify(done.activity));
    store.db.exec(`PRAGMA user_version=${version}`);
    store.db.close();

    const reopened = new WorkspaceStore(path);
    try {
      expect(reopened.work.board().tickets).toEqual(before);
      reopened.work.change({
        type: "comment",
        current: done,
        position: 2,
        text: "Thanks!",
      });
      expect(reopened.work.tickets.get(1).activity).toEqual([
        ...done.activity!,
        expect.objectContaining({ kind: "comment", text: "Thanks!" }),
      ]);
      expect([...reopened.work.queuedJobs()]).toHaveLength(0);
    } finally {
      reopened.db.close();
    }
  },
);

it.each([
  { scope: "project", revoke: false },
  { scope: "private", revoke: false },
  { scope: "private", revoke: true },
])(
  "returns a $scope ticket to the worker thread and invalidates the CLI session on revoked access ($revoke)",
  async ({ scope, revoke }) => {
    const { work, store, provider, dispatch, idle, path } = setup();
    const project = realpathSync(dirname(path));
    store.addProject(address, project, "write", false);
    work.change({
      type: "ticket",
      draft: scope === "project" ? { ...task, project } : task,
    });
    const [first] = work.queuedJobs();
    const request = jobRequest(first!);
    store.start(request, "codex", first);
    const moved = { ...request, project };
    store.useProject(moved, first);
    store.conversations.bindSession(request.thread, "codex", "native-dev");
    store.finish(moved, "complete", handoff, first);
    const [review] = work.queuedJobs();
    const other = jobRequest(review!);
    store.start(other, "codex", review);
    store.finish(
      other,
      "complete",
      { ...handoff, handoffTo: "dev", reply: "Fix missing focus" },
      review,
    );
    if (revoke) {
      const grant = { kind: "agent", agentId: "dev", project } as const;
      store.access.change({ ...grant, level: "none" });
      dispatch.tick();
      expect(provider).not.toHaveBeenCalled();
      const blocked = work.tickets.get(1);
      expect(blocked).toMatchObject({
        status: "blocked",
        blockReason: "access",
      });
      store.access.change({ ...grant, level: "write" });
      work.change({ type: "resumeTicket", current: blocked });
    }
    provider.mockResolvedValueOnce({ reply: "Fixed", outcome: "done" });
    dispatch.tick();
    await idle();
    expect(provider.mock.calls[0]![0]).toMatchObject({
      sessionId: revoke ? undefined : "native-dev",
      workspace: { directory: project },
    });
    expect(provider.mock.calls[0]![0].prompt).toContain("Fix missing focus");
    expect(work.tickets.get(1).chat?.thread).toBe(request.thread);
    expect(store.access.current("dev")).toBe(privateSpace("dev"));
  },
);
