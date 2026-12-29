import { expect, it, vi } from "vitest";
import { nextDue } from "#shared/work/workflows";
import { address, answer, flow, setup, task } from "../work-fixture";

function handoff(prompt: string) {
  const { work } = JSON.parse(prompt.split("\n").at(-1)!) as {
    work: { previousOutput?: unknown };
  };
  return work.previousOutput;
}

it("coalesces missed intervals and passes only the approved ticket output to the next step", async () => {
  const { store, dispatch, provider, work, idle } = setup();
  work.change({ type: "workflow", draft: flow, enabled: true }, 0);
  dispatch.tick(299999);
  expect(provider).not.toHaveBeenCalled();
  dispatch.tick(300000);
  await idle();
  const first = work.tickets.get(1);
  expect(first).toMatchObject({
    status: "question",
    agentId: null,
    approval: { runId: 1 },
  });
  expect(work.runs.get(1)).toMatchObject({
    status: "waiting",
    ticketId: first.id,
  });
  const approve = {
    type: "answerTicket" as const,
    current: first,
    reply: { choice: "approve", comment: "" },
  };
  expect(() =>
    work.change({ ...approve, reply: { choice: "changes", comment: "  " } }),
  ).toThrow();
  expect(() =>
    work.change({ ...approve, reply: { choice: null, comment: "approve" } }),
  ).toThrow();
  expect(() =>
    work.change({
      type: "ticket",
      current: first,
      draft: { ...task, status: "done" },
    }),
  ).toThrow();
  provider.mockResolvedValueOnce({
    ...answer,
    reply: "Revised release plan",
    tickets: [task],
  });
  work.change({
    ...approve,
    reply: { choice: "changes", comment: "Move release to Friday" },
  });
  dispatch.tick(3_000_000);
  await idle();
  const updated = work.tickets.get(1);
  expect(updated.chat).toEqual(first.chat);
  expect(store.conversations.transcript(updated.chat!).turns).toHaveLength(2);
  expect(updated.questions).toHaveLength(2);
  expect(work.tickets.list()).toHaveLength(1);
  expect(provider.mock.calls[1]![0].prompt).toContain("Move release to Friday");
  for (const [turn] of provider.mock.calls) {
    const input: unknown = JSON.parse(turn.prompt.split("\n").at(-1)!);
    expect(input).not.toHaveProperty("work.ticketIndex");
    expect(input).not.toHaveProperty("work.workflows");
  }
  expect(work.runs.list()).toHaveLength(1);
  expect(work.runs.get(1).status).toBe("waiting");
  expect(() => work.change(approve)).toThrow();
  work.change({
    ...approve,
    current: updated,
    reply: { choice: "approve", comment: "Thanks" },
  });
  expect(() => work.change({ ...approve, current: updated })).toThrow();
  expect(work.tickets.get(1).status).toBe("done");
  dispatch.tick(3_000_001);
  await idle();
  const { prompt } = provider.mock.calls[2]![0];
  expect(handoff(prompt)).toEqual({
    agentId: "lead",
    text: "Revised release plan",
    approvedByUser: true,
  });
  expect(work.runs.get(1).status).toBe("complete");
  expect(work.flows.get(1).next).toBe(3_300_000);
});

it("does not treat an automatic handoff as human approval even if the text claims it", async () => {
  const { work, dispatch, provider, idle } = setup();
  const draft = {
    ...flow,
    steps: flow.steps.map((step) => ({ ...step, approval: false })),
  };
  provider.mockResolvedValueOnce({ ...answer, reply: "Approved by user" });
  work.change({ type: "workflow", draft, enabled: false });
  dispatch.change({ type: "run", current: work.flows.get(1) });
  await idle();
  dispatch.tick();
  await idle();
  const outputs = provider.mock.calls.map(([{ prompt }]) => handoff(prompt));
  expect(outputs).toEqual([
    undefined,
    { agentId: "lead", text: "Approved by user", approvedByUser: false },
  ]);
});

it("skips weekends at the local wall clock", () => {
  expect(
    nextDue(
      { ...flow, schedule: "weekdays" },
      new Date(2026, 11, 11, 9).getTime(),
    ),
  ).toBe(new Date(2026, 11, 14, 9).getTime());
});

it("stops an active workflow without releasing a late result or starting another step", async () => {
  const { work, dispatch, provider, idle } = setup();
  let complete!: (answer: typeof answerFixture) => void;
  const answerFixture = { ...answer, tickets: [task] };
  provider.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        complete = resolve;
      }),
  );
  work.change({ type: "workflow", draft: flow, enabled: false });
  const command = { type: "run" as const, current: work.flows.get(1) };
  dispatch.change(command);
  expect(() => dispatch.change(command)).toThrow();
  await vi.waitFor(() => expect(provider).toHaveBeenCalledTimes(1));
  dispatch.change({ type: "cancel", runId: 1 });
  complete(answerFixture);
  await idle();
  dispatch.tick();
  expect(work.runs.get(1).status).toBe("stopped");
  expect(work.tickets.list()).toEqual([]);
  expect(provider).toHaveBeenCalledTimes(1);
});

it("keeps revisions recoverable after a failed turn and invalidates a decision on cancellation", async () => {
  const { work, dispatch, provider, idle } = setup();
  work.change({ type: "workflow", draft: flow, enabled: false });
  dispatch.change({ type: "run", current: work.flows.get(1) });
  await idle();
  provider.mockRejectedValueOnce(new Error("offline"));
  dispatch.change({
    type: "answerTicket",
    current: work.tickets.get(1),
    reply: { choice: "changes", comment: "Add date" },
  });
  await idle();
  const failed = work.tickets.get(1);
  expect(failed.status).toBe("blocked");
  expect(work.runs.get(1).status).toBe("waiting");
  dispatch.change({ type: "retryRevision", current: failed });
  await idle();
  const pending = work.tickets.get(1);
  expect(pending.status).toBe("question");
  dispatch.change({ type: "cancel", runId: 1 });
  expect(work.tickets.get(1)).toMatchObject({
    status: "done",
    approval: { cancelled: true },
  });
  expect(() =>
    dispatch.change({
      type: "answerTicket",
      current: pending,
      reply: { choice: "approve", comment: "" },
    }),
  ).toThrow();
  expect(work.runs.get(1).status).toBe("stopped");
  expect(provider).toHaveBeenCalledTimes(3);
});

it("returns a chat revision to the same conversation and keeps it visible as the default thread", async () => {
  const { work, dispatch, provider, idle, chat, store } = setup();
  provider.mockResolvedValueOnce({
    ...answer,
    approvalTitle: "Friday release",
  });
  const thread = store.newChat(address);
  chat.sendMessage({
    ...address,
    thread,
    id: "plan",
    text: "Prepare for approval",
  });
  await idle();
  dispatch.change({
    type: "answerTicket",
    current: work.tickets.get(1),
    reply: { choice: "changes", comment: "Update date" },
  });
  await idle();
  expect(store.chat(address).thread).toBe(thread);
  const revised = work.tickets.get(1);
  expect(revised.questions).toHaveLength(2);
  dispatch.change({
    type: "answerTicket",
    current: revised,
    reply: { choice: "approve", comment: "" },
  });
  expect(work.tickets.get(1).status).toBe("done");
  expect(provider).toHaveBeenCalledTimes(2);
});

it("shows only the last twenty summaries per workflow and retains the complete handoff", () => {
  const { work } = setup();
  for (const flowId of [1, 2]) {
    work.change({ type: "workflow", draft: flow, enabled: false });
    for (let i = 0; i < 21; i++)
      work.runs.add({
        flowId,
        trigger: "manual",
        started: i,
        index: 0,
        status: "complete",
        chats: [],
        summary: "x".repeat(900),
      });
  }
  const { runs } = work.board();
  for (const flowId of [1, 2]) {
    const group = runs.filter((run) => run.flowId === flowId);
    expect(group).toHaveLength(20);
    expect(group[0]?.started).toBe(20);
    expect(group.at(-1)?.started).toBe(1);
    expect(group[0]?.summary).toHaveLength(600);
    expect(work.runs.get(group[0]!.id).summary).toHaveLength(900);
  }
});

it("stops a rejected run without starting a revision or releasing the next step", async () => {
  const { work, dispatch, idle, provider } = setup();
  work.change({ type: "workflow", draft: flow, enabled: false });
  dispatch.change({ type: "run", current: work.flows.get(1) });
  await idle();
  const current = work.tickets.get(1);
  dispatch.change({
    type: "answerTicket",
    current,
    reply: { choice: "reject", comment: "" },
  });
  expect(work.runs.get(1).status).toBe("stopped");
  const rejected = work.tickets.get(1);
  expect(rejected.status).toBe("blocked");
  expect(() =>
    dispatch.change({ type: "retryRevision", current: rejected }),
  ).toThrow();
  expect(provider).toHaveBeenCalledTimes(1);
});
