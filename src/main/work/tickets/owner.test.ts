import type { AgentAnswer } from "../../providers/contract";
import { expect, it } from "vitest";
import { WorkspaceStore } from "../../db/workspace-store";
import { address, setup, task } from "../work-fixture";

const mine = { ...task, agentId: "me" };
const decision: AgentAnswer = {
  reply: "Awaiting confirmation",
  outcome: "blocked",
  askAgentId: "lead",
  question: {
    requestType: "decision",
    text: "Generate a sample PDF?",
    humanOnly: false,
    suggestions: ["Yes"],
  },
};

it("keeps a chat assignment manual and holds the dependent worker across restart", () => {
  const { store, path } = setup();
  const request = {
    ...address,
    id: "plan",
    thread: store.newChat(address),
    text: "Assign the first step to me",
  };
  store.start(request, "codex");
  store.finish(request, "complete", {
    reply: "Planned",
    tickets: [
      { ...mine, backlog: false },
      { ...task, backlog: false, after: ["step-1"] },
    ],
  });
  store.db.close();
  const reopened = new WorkspaceStore(path);
  try {
    const { work } = reopened;
    const current = work.tickets.get(1);
    expect(current).toMatchObject({
      agentId: "me",
      status: "todo",
      project: null,
    });
    expect(work.board().tickets.find((item) => item.id === 2)?.status).toBe(
      "waiting",
    );
    expect([...work.queuedJobs()]).toHaveLength(0);
    const finish = {
      type: "ticket" as const,
      current,
      draft: { ...mine, status: "done" },
    };
    expect(() => work.change(finish, Date.now(), "lead")).toThrow();
    work.change(finish);
    expect([...work.queuedJobs()]).toMatchObject([
      { agentId: "dev", ticket: { id: 2 } },
    ]);
  } finally {
    reopened.db.close();
  }
});

it("hands the running ticket to the owner without dispatching a fictitious agent", async () => {
  const { work, dispatch, provider, idle } = setup();
  provider.mockResolvedValueOnce({
    reply: "Prepare slides",
    outcome: "handoff",
    handoffTo: "me",
  });
  dispatch.change({ type: "ticket", draft: task });
  await idle();
  dispatch.tick();
  expect(work.tickets.get(1)).toMatchObject({
    agentId: "me",
    status: "todo",
    activity: [{ kind: "handoff", authorId: "dev", text: "Prepare slides" }],
  });
  expect(provider).toHaveBeenCalledTimes(1);
});

it("rejects agent or free-text consent and never resumes rejected work or its dependents", async () => {
  const { work, dispatch, provider, idle, path, store } = setup();
  provider.mockResolvedValueOnce(decision);
  work.change({ type: "ticket", draft: task });
  work.change({
    type: "ticket",
    draft: { ...task, agentId: "lead", dependsOn: [1] },
  });
  dispatch.tick();
  await idle();
  const current = work.tickets.get(1);
  expect(current).toMatchObject({
    status: "question",
    questions: [{ humanOnly: true, suggestions: ["approve", "reject"] }],
  });
  const approve = {
    type: "answerTicket" as const,
    current,
    reply: { choice: "approve", comment: "" },
  };
  expect(() => work.change(approve, Date.now(), "lead")).toThrow();
  expect(() =>
    work.change({ ...approve, reply: { choice: null, comment: "approve" } }),
  ).toThrow();
  dispatch.change({ ...approve, reply: { choice: "reject", comment: "" } });
  store.db.close();
  const reopened = new WorkspaceStore(path);
  try {
    const next = reopened.work;
    const blocked = next.tickets.get(1);
    expect(blocked.status).toBe("blocked");
    expect(() => next.change(approve)).toThrow();
    expect(() =>
      next.change({ type: "resumeTicket", current: blocked }),
    ).toThrow();
    expect(() =>
      next.change({ type: "ticket", current: blocked, draft: task }),
    ).toThrow();
    expect([...next.queuedJobs()]).toHaveLength(0);
  } finally {
    reopened.db.close();
  }
});

it("consumes simulated consent once and continues the requesting conversation", async () => {
  const { work, dispatch, provider, idle } = setup();
  provider
    .mockResolvedValueOnce(decision)
    .mockResolvedValueOnce({ reply: "Sample generated", outcome: "done" });
  dispatch.change({ type: "ticket", draft: task });
  await idle();
  const current = work.tickets.get(1);
  const command = {
    type: "answerTicket" as const,
    current,
    reply: { choice: "approve", comment: "" },
  };
  dispatch.change(command);
  expect(() => dispatch.change(command)).toThrow();
  await idle();
  expect(work.tickets.get(1)).toMatchObject({
    chat: current.chat,
    status: "done",
  });
  expect(provider).toHaveBeenCalledTimes(2);
});
