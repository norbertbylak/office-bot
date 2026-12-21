import { realpathSync } from "node:fs";
import { dirname } from "node:path";
import { expect, it } from "vitest";
import { canMessageAgent, ownerReply } from "#shared/work/decision";
import { ticketLimits, type Ticket } from "#shared/work/tickets";
import { WorkspaceStore } from "../../db/workspace-store";
import { jobRequest } from "../job";
import { address, setup, task } from "../work-fixture";

const recipient = { agentId: "dev", name: "dev", start: 0 };

function message(current: Ticket) {
  return {
    type: "comment" as const,
    text: "@dev Where is the change and is it needed?",
    mentions: [recipient],
    recipientId: canMessageAgent(current) ? recipient.agentId : undefined,
    current,
    position: current.activity?.length ?? 0,
  };
}

it("returns the full reply to the owner without rerunning the completed assignment", async () => {
  const { work, store, dispatch, provider, idle, path } = setup();
  const reply = "Details. ".repeat(550) + "No change needed.";
  provider
    .mockResolvedValueOnce({ reply: "Original result", outcome: "done" })
    .mockResolvedValueOnce({ reply, outcome: "handoff", handoffTo: "me" });
  dispatch.change({ type: "ticket", draft: task });
  await idle();
  const done = work.tickets.get(1);
  const question = message(done);
  dispatch.change(question);
  expect(() => dispatch.change(question)).toThrow();
  await idle();
  dispatch.tick();
  expect(provider).toHaveBeenCalledTimes(2);
  const turn = provider.mock.calls[1]![0];
  const first = provider.mock.calls[0]![0];
  expect(turn.workspace).toEqual(first.workspace);
  expect(turn.response.schema).toEqual(first.response.schema);
  expect(JSON.parse(turn.prompt.split("\n").at(-1)!)).toMatchObject({
    user: question.text,
    work: { details: [{ activity: done.activity }] },
  });
  store.db.close();
  const reopened = new WorkspaceStore(path);
  try {
    const ticket = reopened.work.tickets.get(1);
    expect(ticket).toMatchObject({
      status: "todo",
      agentId: "me",
      chat: done.chat,
    });
    expect(ownerReply(ticket)?.text).toBe(reply);
    expect(ticket.completedAt).toBeUndefined();
    expect(ticket.activity?.map((entry) => entry.kind)).toEqual([
      "result",
      "assignment",
      "handoff",
    ]);
    expect(
      reopened.conversations.transcript(done.chat!).turns.at(-1),
    ).toMatchObject({
      text: question.text,
      reply,
    });
    expect([...reopened.work.queuedJobs()]).toEqual([]);
    reopened.work.change({
      type: "ticket",
      current: ticket,
      draft: { ...ticket, status: "done" },
    });
    expect(reopened.work.tickets.get(1).status).toBe("done");
  } finally {
    reopened.db.close();
  }
});

it("clears a delivered report when the owner asks the creator to finish the ticket again", async () => {
  const { store, work, dispatch, provider, idle } = setup();
  const origin = {
    ...address,
    id: "delegate",
    thread: store.newChat(address),
    text: "Delegate the build check",
  };
  store.start(origin, "codex");
  store.finish(origin, "complete", { tickets: [{ ...task, backlog: false }] });
  provider
    .mockResolvedValueOnce({ outcome: "done", reply: "Checked build 1" })
    .mockResolvedValueOnce({ reply: "Build 1 passed" })
    .mockResolvedValueOnce({ outcome: "done", reply: "Checked build 2" });
  dispatch.tick();
  await idle();
  dispatch.tick();
  await idle();
  const current = work.tickets.get(1);
  expect(current.report).toEqual({ state: "sent", text: "Build 1 passed" });
  work.change({
    type: "comment",
    current,
    position: current.activity!.length,
    text: "@lead Check build 2",
    mentions: [{ start: 0, agentId: "lead", name: "lead" }],
    recipientId: "lead",
  });
  expect(work.tickets.get(1).report).toBeNull();
  dispatch.tick();
  await idle();
  const completed = work.tickets.get(1);
  expect(completed).toMatchObject({
    status: "done",
    agentId: "lead",
    report: null,
  });
  expect(completed.activity).toMatchObject([
    { kind: "result", text: "Checked build 1" },
    { kind: "assignment", toId: "lead" },
    { kind: "result", text: "Checked build 2" },
  ]);
  expect([...work.queuedJobs()]).toEqual([]);
});

it("delivers a pending pre-upgrade assignment once even with a later note", () => {
  const { work, store, path } = setup();
  work.change({ type: "ticket", draft: { ...task, status: "done" } });
  const question = message(work.tickets.get(1));
  work.change(question);
  work.change({
    type: "comment",
    current: work.tickets.get(1),
    position: 1,
    text: "Additional context",
  });
  store.db.exec(
    "UPDATE tickets SET data=json_remove(data,'$.messageAt'); PRAGMA user_version=12",
  );
  store.db.close();
  const reopened = new WorkspaceStore(path);
  try {
    const [job] = reopened.work.queuedJobs();
    const request = jobRequest(job!);
    expect(request.text).toBe(question.text);
    reopened.start(request, "codex", job);
    reopened.finish(
      request,
      "complete",
      { reply: "Answered", outcome: "done" },
      job,
    );
    const current = reopened.work.tickets.get(1);
    reopened.work.change({
      type: "ticket",
      current,
      draft: { ...current, status: "todo" },
    });
    const [next] = reopened.work.queuedJobs();
    expect(jobRequest(next!).text).toBe("");
  } finally {
    reopened.db.close();
  }
});

it("delivers an addressed backlog request and drains later messages once in order across a restart", () => {
  const { work, store, path } = setup();
  work.change({
    type: "ticket",
    draft: { ...task, agentId: "me", status: "backlog" },
  });
  const send = (text: string) =>
    work.change({ ...message(work.tickets.get(1)), text });
  send("@dev Please verify before changing anything");
  const [first] = work.queuedJobs();
  const request = jobRequest(first!);
  expect(request.text).toBe("@dev Please verify before changing anything");
  store.start(request, "codex", first);
  send("@dev What was the cause?");
  send("@dev Is a fix needed?");
  work.change({
    type: "comment",
    current: work.tickets.get(1),
    position: 3,
    text: "Private note",
  });
  store.finish(
    request,
    "complete",
    { reply: "Verified.", outcome: "review" },
    first,
  );
  store.db.close();
  const reopened = new WorkspaceStore(path);
  try {
    for (const text of ["@dev What was the cause?", "@dev Is a fix needed?"]) {
      const [job] = reopened.work.queuedJobs();
      const next = jobRequest(job!);
      expect(next.text).toBe(text);
      expect(next.thread).toBe(request.thread);
      reopened.start(next, "codex", job);
      reopened.finish(
        next,
        "complete",
        { reply: "Answered.", outcome: "done" },
        job,
      );
    }
    expect([...reopened.work.queuedJobs()]).toEqual([]);
    expect(reopened.work.tickets.get(1).activity).toHaveLength(7);
  } finally {
    reopened.db.close();
  }
});

it("cannot impersonate the owner or start work from a mention alone", () => {
  const { work } = setup();
  for (const status of ["backlog", "done"])
    work.change({ type: "ticket", draft: { ...task, status } });
  work.change({
    ...message(work.tickets.get(1)),
    recipientId: undefined,
    mentions: [],
  });
  expect(work.tickets.get(1).status).toBe("backlog");
  const note = () => ({
    ...message(work.tickets.get(2)),
    recipientId: undefined,
  });
  work.change(note(), Date.now(), "lead");
  work.change({ ...note(), mentions: [] });
  work.change({ ...note(), text: "@dev " });
  const inline = {
    ...note(),
    text: "See @dev",
    mentions: [{ ...recipient, start: 4 }],
  };
  work.change(inline);
  expect(() => work.change(inline)).toThrow();
  expect(work.tickets.get(2).activity?.map((entry) => entry.kind)).toEqual([
    "comment",
    "comment",
    "comment",
    "comment",
  ]);
  expect(work.tickets.get(2).status).toBe("done");
  expect([...work.queuedJobs()]).toEqual([]);
});

it("keeps a note passive while the owner’s ticket is waiting for a dependency", () => {
  const { work } = setup();
  work.change({ type: "ticket", draft: { ...task, status: "backlog" } });
  work.change({
    type: "ticket",
    draft: { ...task, agentId: "me", dependsOn: [1] },
  });
  const waiting = work.board().tickets.find(({ id }) => id === 2)!;
  expect(waiting.status).toBe("waiting");
  work.change(message(waiting));
  const delayed = message(work.board().tickets.find(({ id }) => id === 2)!);
  const first = work.tickets.get(1);
  work.change({
    type: "ticket",
    current: first,
    draft: { ...task, status: "done" },
  });
  expect(() => work.change(delayed)).toThrow();
  expect(work.tickets.get(2).activity).toHaveLength(1);
  expect(work.tickets.get(2).agentId).toBe("me");
  expect([...work.queuedJobs()]).toEqual([]);
});

it("respects existing project restrictions when retrying a failed comment", async () => {
  const { store, path, work, dispatch, provider, idle } = setup();
  const project = realpathSync(dirname(path));
  store.addProject(address, project, "read", false);
  work.change({ type: "ticket", draft: { ...task, project, agentId: "me" } });
  provider.mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce({
    reply: "No changes.",
    outcome: "handoff",
    handoffTo: "me",
  });
  const question = message(work.tickets.get(1));
  dispatch.change(question);
  await idle();
  const current = work.tickets.get(1);
  expect(current.status).toBe("blocked");
  work.change({ type: "comment", current, position: 1, text: "For reference" });
  dispatch.change({ type: "resumeTicket", current });
  await idle();
  expect(provider).toHaveBeenCalledTimes(2);
  for (const [turn] of provider.mock.calls) {
    expect(JSON.parse(turn.prompt.split("\n").at(-1)!)).toMatchObject({
      user: question.text,
    });
    expect(turn.workspace).toMatchObject({
      readOnly: true,
      directory: project,
    });
  }
  const history = store.conversations.transcript(current.chat!);
  expect(history.turns.map((turn) => turn.text)).toEqual([question.text, ""]);
  expect(ownerReply(work.tickets.get(1))?.text).toBe("No changes.");
});

it("shows the complete recommendation in discussion even when an existing result is a clipped prefix", async () => {
  const { provider, dispatch, idle, work } = setup();
  const reply = "X".repeat(ticketLimits.comment) + "Final recommendation";
  provider.mockResolvedValueOnce({ outcome: "done", reply });
  dispatch.change({ type: "ticket", draft: task });
  await idle();
  const ticket = work.tickets.get(1);
  const entry = ticket.activity![0]!;
  expect(entry.text).toBe(reply);
  entry.text = entry.text.slice(0, ticketLimits.comment);
  work.tickets.save({ ...ticket, status: "backlog" });
  expect(work.board().tickets[0]?.activity?.[0]?.text).toBe(reply);
  entry.text = "Z".repeat(ticketLimits.comment);
  work.tickets.save(ticket);
  expect(work.board().tickets[0]?.activity?.[0]?.text).toBe(entry.text);
});

it("runs a handoff once before delivering a queued owner message across restart", () => {
  const { work, store, path } = setup();
  work.change({ type: "ticket", draft: task });
  const [first] = work.queuedJobs();
  const request = jobRequest(first!);
  store.start(request, "codex", first);
  const question = message(work.tickets.get(1));
  work.change(question);
  store.finish(
    request,
    "complete",
    { outcome: "handoff", handoffTo: "lead", reply: "Test the build" },
    first,
  );
  store.db.close();

  const reopened = new WorkspaceStore(path);
  try {
    const [test] = reopened.work.queuedJobs();
    const verification = jobRequest(test!);
    expect(verification).toMatchObject({ agentId: "lead", text: "" });
    reopened.start(verification, "codex", test);
    reopened.finish(
      verification,
      "complete",
      { outcome: "done", reply: "Build passed" },
      test,
    );
    const [next] = reopened.work.queuedJobs();
    const followUp = jobRequest(next!);
    expect(followUp).toMatchObject({
      agentId: "dev",
      text: question.text,
      thread: request.thread,
    });
    reopened.start(followUp, "codex", next);
    reopened.finish(
      followUp,
      "complete",
      { outcome: "handoff", handoffTo: "me", reply: "Answered" },
      next,
    );
    expect(ownerReply(reopened.work.tickets.get(1))?.text).toBe("Answered");
    expect([...reopened.work.queuedJobs()]).toEqual([]);
  } finally {
    reopened.db.close();
  }
});
