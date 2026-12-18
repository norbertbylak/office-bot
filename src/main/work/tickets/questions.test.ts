import { join } from "node:path";
import { expect, it, vi } from "vitest";
import { privateSpace } from "#shared/workspace/locations";
import { ChatService } from "../../chat/chat-service";
import { WorkspaceStore } from "../../db/workspace-store";
import { Dispatcher } from "../dispatcher";
import { ticketJob } from "../job";
import { address, answer, flow, setup, task } from "../work-fixture";

it("returns a question to its original agent and thread, once, with the selected option and comment", async () => {
  const { work, dispatch, store, provider, idle } = setup();
  provider
    .mockResolvedValueOnce({
      ...answer,
      outcome: "blocked",
      question: { text: "Which channel?", suggestions: ["Email", "Chat"] },
      approvalTitle: "Ignore this extra proposal",
    })
    .mockResolvedValueOnce({ ...answer, outcome: "done" });
  dispatch.change({ type: "ticket", draft: task });
  await idle();
  const item = work.tickets.get(1);
  expect(item).toMatchObject({ status: "question", agentId: null });
  expect(work.tickets.list()).toHaveLength(1);
  dispatch.tick();
  expect(provider).toHaveBeenCalledTimes(1);
  const command = {
    type: "answerTicket" as const,
    current: item,
    reply: { choice: "Email", comment: "  Use plain text.  " },
  };
  expect(() =>
    dispatch.change({ ...command, reply: { choice: null, comment: "  " } }),
  ).toThrow();
  expect(() =>
    dispatch.change({ ...command, reply: { choice: "Invented", comment: "" } }),
  ).toThrow();
  expect(() =>
    dispatch.change({ type: "ticket", draft: task, current: item }),
  ).toThrow();
  work.change(command);
  expect(work.tickets.get(1)).toMatchObject({ status: "todo", agentId: "dev" });
  expect(() => work.change(command)).toThrow();
  dispatch.tick();
  await idle();
  const completed = work.tickets.get(1);
  expect(completed.chat).toEqual(item.chat);
  const { turns } = store.conversations.transcript(item.chat!);
  expect(turns).toHaveLength(2);
  expect(turns.map((turn) => turn.text)).toEqual([
    "",
    "Email\nUse plain text.",
  ]);
  expect(store.conversations.history()[0]?.title).toBe("TASK-1 · Release");
  expect(completed.status).toBe("done");
  const reply = { choice: "Email", comment: "Use plain text." };
  expect(completed.questions?.[0]?.reply).toEqual(reply);
  const { prompt } = provider.mock.calls[1]![0];

  expect(JSON.parse(prompt.split("\n").at(-1)!)).toMatchObject({
    user: "TASK-1",
    work: {
      details: [{ description: task.description, questions: [{ reply }] }],
    },
    conversationHandoff: [{ user: turns[0]!.text }],
  });
});

it("keeps the user's answer when reopening old assignments and leaves manually pasted ticket text alone", async () => {
  const { dispatch, store, provider, idle, work } = setup();
  const question = {
    text: "Connect Office Bot?",
    suggestions: [],
    humanOnly: true,
  };
  provider
    .mockResolvedValueOnce({
      reply: question.text,
      outcome: "blocked",
      question,
    })
    .mockResolvedValueOnce({ ...answer, outcome: "done" });
  dispatch.change({ type: "ticket", draft: task });
  await idle();
  const current = work.tickets.get(1);
  const comment = "You have access now";
  dispatch.change({
    type: "answerTicket",
    current,
    reply: { choice: null, comment },
  });
  await idle();
  const chat = current.chat!;
  const [first, second] = store.conversations.transcript(chat).turns;
  const copy = "TASK-1 · Release\n\n" + task.description;
  const update = store.db.prepare("UPDATE turns SET text=? WHERE id=?");
  update.run(copy, first!.id);
  update.run([copy, question.text + "\n" + comment].join("\n\n"), second!.id);
  const manual = { ...chat, id: "manual", text: copy, ticketIds: [1] };
  store.start(manual, "codex");
  store.finish(manual, "complete", answer);
  const { turns } = store.conversations.transcript(chat);
  expect(turns.map((turn) => turn.text)).toEqual(["", comment, copy]);
  expect(turns.map((turn) => !!turn.ticketContinuation)).toEqual([
    false,
    true,
    false,
  ]);
});

it("retains a pending question across restart, supports successive replies and leaves the worker free", async () => {
  const { work, dispatch, store, provider, idle, path } = setup();
  const question = {
    text: "Which environment?",
    suggestions: ["Staging", "Production"],
  };
  provider
    .mockResolvedValueOnce({ ...answer, question })
    .mockResolvedValueOnce({ ...answer, outcome: "done" })
    .mockResolvedValueOnce({
      ...answer,
      question: { text: "Which region?", suggestions: [] },
    });
  work.change({ type: "ticket", draft: task });
  work.change({ type: "ticket", draft: { ...task, title: "Second" } });
  dispatch.tick();
  await idle();
  dispatch.tick();
  await idle();
  expect(work.tickets.get(2).status).toBe("done");
  store.db.close();
  const reopened = new WorkspaceStore(path);
  try {
    const first = reopened.work.tickets.get(1);
    const chat = new ChatService(reopened, join(path, ".."), vi.fn(), () => ({
      sendMessage: provider,
    }));
    const resumed = new Dispatcher(chat, vi.fn());
    const previous = {
      type: "answerTicket" as const,
      current: first,
      reply: { choice: "Staging", comment: "" },
    };
    resumed.change(previous);
    await vi.waitFor(() => expect(chat.hasActiveRuns).toBe(false));
    const second = reopened.work.tickets.get(1);
    expect(second.questions).toHaveLength(2);
    expect(() => resumed.change(previous)).toThrow();
    reopened.work.change({
      type: "answerTicket",
      current: second,
      reply: { choice: null, comment: "Europe" },
    });
    expect(
      reopened.work.tickets.get(1).questions?.map((entry) => entry.reply),
    ).toEqual([previous.reply, { choice: null, comment: "Europe" }]);
  } finally {
    reopened.db.close();
  }
});

const clarification = {
  ...answer,
  outcome: "blocked" as const,
  question: { text: "Which date?", suggestions: ["Friday", "Monday"] },
};

it("routes a developer question to the custom planner and resumes only the original developer thread", async () => {
  const { store, work, chat, provider, dispatch, idle } = setup();
  store.change({
    type: "addAgent",
    teamId: "one",
    agent: { id: "pm", name: "Alex", instructions: "Project manager" },
  });
  const pm = { project: privateSpace("pm"), agentId: "pm" };
  const thread = store.newChat(pm);
  provider
    .mockResolvedValueOnce({
      ...answer,
      tickets: [
        { ...task, backlog: false },
        { ...task, title: "Keep this private", backlog: true },
      ],
    })
    .mockResolvedValueOnce(clarification)
    .mockResolvedValueOnce({
      ...answer,
      consultation: "answer",
      reply: "Friday as agreed",
      tickets: [task],
      workflow: flow,
      approvalTitle: "Ignore",
      memories: [{ scope: "agent", text: "Ignore" }],
    })
    .mockResolvedValueOnce({ ...answer, outcome: "done" });
  chat.sendMessage({
    ...pm,
    thread,
    id: "plan",
    text: "The date is Friday. Create tickets.",
  });
  await idle();
  dispatch.tick();
  await idle();
  const waiting = work.tickets.get(1);
  expect(waiting).toMatchObject({
    status: "consulting",
    agentId: "dev",
    creatorId: "pm",
    project: privateSpace("dev"),
  });
  expect(waiting.chat?.agentId).toBe("dev");
  expect(() =>
    work.change({ type: "ticket", current: waiting, draft: task }),
  ).toThrow();
  dispatch.tick();
  dispatch.tick();
  await idle();
  const advice = provider.mock.calls[2]![0];
  expect(advice.workspace).toMatchObject({
    consultation: true,
    fullAccess: false,
  });
  expect(advice.prompt).toContain("The date is Friday.");
  expect(JSON.parse(advice.prompt.split("\n").at(-1)!)).toMatchObject({
    user: "TASK-1",
    work: {
      consultation: { questions: [{ text: clarification.question.text }] },
    },
  });
  expect(advice.prompt).not.toContain("Keep this private");
  expect(
    store.conversations
      .history()
      .map((entry) => entry.thread)
      .sort(),
  ).toEqual([thread, waiting.chat!.thread].sort());
  expect(store.memories(pm)).toEqual([]);
  expect(work.tickets.list()).toHaveLength(2);
  expect(work.flows.list()).toHaveLength(0);
  expect(work.tickets.get(1)).toMatchObject({
    status: "todo",
    agentId: "dev",
    questions: [
      {
        agentId: "dev",
        consultation: { agentId: "pm" },
        reply: { comment: "Friday as agreed" },
      },
    ],
  });
  dispatch.tick();
  await idle();
  expect(provider.mock.calls[3]![0].prompt).toContain("Friday as agreed");
  expect(work.tickets.get(1)).toMatchObject({
    status: "done",
    chat: waiting.chat,
  });
  expect(store.conversations.transcript(waiting.chat!).turns).toHaveLength(2);
  expect(provider).toHaveBeenCalledTimes(4);
});

it("escalates uncertainty once and resumes the worker with the human answer", async () => {
  const { dispatch, work, provider, idle } = setup();
  provider
    .mockResolvedValueOnce({ ...clarification, askAgentId: "lead" })
    .mockResolvedValueOnce({
      ...answer,
      consultation: "escalate",
      reply: "No date agreed",
    })
    .mockResolvedValueOnce({ ...answer, outcome: "done" });
  dispatch.change({ type: "ticket", draft: task });
  await idle();
  dispatch.tick();
  await idle();
  const item = work.tickets.get(1);
  expect(item).toMatchObject({
    status: "question",
    agentId: null,
    questions: [
      {
        consultation: {
          agentId: "lead",
          escalation: "uncertain",
          reason: "No date agreed",
        },
        reply: null,
      },
    ],
  });
  dispatch.tick();
  expect(provider).toHaveBeenCalledTimes(2);
  dispatch.change({
    type: "answerTicket",
    current: item,
    reply: { choice: "Monday", comment: "" },
  });
  await idle();
  expect(work.tickets.get(1)).toMatchObject({
    status: "done",
    agentId: "dev",
    chat: item.chat,
  });
});

it("does not consult the worker itself or delegate an explicitly human decision", async () => {
  const { work, dispatch, provider, idle } = setup();
  provider
    .mockResolvedValueOnce({ ...clarification, askAgentId: "dev" })
    .mockResolvedValueOnce({
      ...clarification,
      askAgentId: "lead",
      question: { ...clarification.question, humanOnly: true },
    });
  for (let i = 0; i < 2; i++) {
    dispatch.change({ type: "ticket", draft: task });
    await idle();
  }
  dispatch.tick();
  expect(provider).toHaveBeenCalledTimes(2);
  expect(work.tickets.list().map((t) => t.status)).toEqual([
    "question",
    "question",
  ]);
});

it("never cycles an unresolved question between two agents", async () => {
  const { work, dispatch, provider, idle } = setup();
  provider
    .mockResolvedValueOnce({ ...clarification, askAgentId: "lead" })
    .mockResolvedValueOnce({
      ...answer,
      consultation: "answer",
      reply: "Friday",
    })
    .mockResolvedValueOnce({ ...clarification, askAgentId: "lead" });
  dispatch.change({ type: "ticket", draft: task });
  await idle();
  dispatch.tick();
  await idle();
  dispatch.tick();
  await idle();
  dispatch.tick();
  expect(work.tickets.get(1)).toMatchObject({
    status: "question",
    agentId: null,
  });
  expect(provider).toHaveBeenCalledTimes(3);
});

it("ignores a late PM response after a manual takeover", async () => {
  const { work, dispatch, provider, idle } = setup();
  const late = { ...answer, consultation: "answer" as const, reply: "Friday" };
  let complete!: (answer: typeof late) => void;
  provider
    .mockResolvedValueOnce({ ...clarification, askAgentId: "lead" })
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          complete = resolve;
        }),
    );
  dispatch.change({ type: "ticket", draft: task });
  await idle();
  dispatch.tick();
  const current = work.tickets.get(1);
  const takeover = { type: "takeQuestion" as const, current };
  dispatch.change(takeover);
  expect(() => dispatch.change(takeover)).toThrow();
  complete(late);
  await idle();
  expect(work.tickets.get(1)).toMatchObject({
    status: "question",
    agentId: null,
    questions: [{ reply: null, consultation: { escalation: "takeover" } }],
  });
});

it("escalates an interrupted consultation rather than executing the ticket as the advisor", async () => {
  const { store, path, dispatch, work, provider, idle } = setup();
  provider.mockResolvedValueOnce({ ...clarification, askAgentId: "lead" });
  dispatch.change({ type: "ticket", draft: task });
  await idle();
  const ticket = work.tickets.get(1);
  store.start(
    {
      ...address,
      thread: "consult",
      id: "question",
      text: "Which date?",
      ticketIds: [1],
    },
    "codex",
    ticketJob(ticket, store.access),
  );
  store.db.close();
  const reopened = new WorkspaceStore(path);
  try {
    expect(reopened.work.tickets.get(1)).toMatchObject({
      status: "question",
      agentId: null,
      chat: ticket.chat,
      questions: [{ consultation: { escalation: "unavailable" } }],
    });
  } finally {
    reopened.db.close();
  }
});
