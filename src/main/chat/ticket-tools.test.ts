import { mkdirSync, realpathSync } from "node:fs";
import { dirname, join } from "node:path";
import { expect, it } from "vitest";
import { privateSpace } from "#shared/workspace/locations";
import { jobRequest } from "../work/job";
import { address, flow, setup, task } from "../work/work-fixture";

import { answerFormats } from "../providers/answer";
import type { AgentAnswer } from "../providers/contract";

const change = {
  key: "TASK-1",
  title: "Test recovery",
  description: null,
  agentId: "dev",
  status: null,
  goal: null,
};
const remove = { name: "delete_tickets" as const, keys: ["TASK-1"] };
const draft = { ...task, agentId: null, status: "backlog" };

function fixture(agentId = "lead") {
  const office = setup();
  const folder = join(realpathSync(dirname(office.path)), "project");
  mkdirSync(folder);
  const { chat, store, work, provider } = office;
  work.change({ type: "ticket", draft });
  const owner = { agentId, project: privateSpace(agentId) };
  const request = {
    ...owner,
    thread: store.newChat(owner),
    id: "message",
    text: "Clean up the board",
  };
  const last = () => store.chat(owner, request.thread).turns.at(-1)!;
  function send(tool: NonNullable<AgentAnswer["tool"]>) {
    provider.mockResolvedValueOnce({ reply: "Saved", tool });
    chat.sendMessage(request);
  }
  async function confirm() {
    const pending = await office.pending();
    expect(pending).toMatchObject({
      operation: "deleteTickets",
      question: "TASK-1 · Release",
    });
    return pending.id;
  }
  return { ...office, request, send, last, confirm, folder };
}

it.each(["lead", "dev"])(
  "limits %s's phone tools and restores desktop confirmation in the same thread",
  async (agentId) => {
    const { chat, work, request, provider, idle, last, confirm } =
      fixture(agentId);
    const answer = {
      reply: "Use desktop chat to delete this ticket.",
      memories: [],
      tickets: [],
      approvalTitle: null,
      tool: null,
    };
    provider.mockImplementationOnce(({ response }) =>
      Promise.resolve(response.parse(answer)),
    );
    chat.sendMessage(request, undefined, undefined, {
      digest: "phone",
      canManage: () => false,
    });
    await idle();
    const phone = provider.mock.calls[0]![0];
    expect(JSON.stringify(phone.response.schema)).not.toContain(
      "delete_tickets",
    );
    expect(() => phone.response.parse({ ...answer, tool: remove })).toThrow();
    expect(last()).toMatchObject({ status: "complete", reply: answer.reply });

    provider.mockResolvedValueOnce({ reply: "Deleted", tool: remove });
    chat.sendMessage({ ...request, id: "desktop" });
    chat.requests.decide(await confirm(), "deny");
    await idle();
    expect(last().status).toBe("deleteCancelled");
    expect(work.tickets.count()).toBe(1);

    provider.mockImplementationOnce(({ response }) =>
      Promise.resolve(
        response.parse({
          ...answer,
          reply: "Updated",
          tool: { name: "update_tickets", changes: [change] },
        }),
      ),
    );
    chat.sendMessage({ ...request, id: "edit" }, undefined, undefined, {
      digest: "edit",
      canManage: () => false,
    });
    await idle();
    expect(work.tickets.get(1).title).toBe(change.title);
  },
);

it.each(["lead", "dev"])(
  "lets %s see explicitly referenced descriptions and edit existing assignments without starting the backlog",
  async (agentId) => {
    const { work, store, provider, chat, request, idle, folder } =
      fixture(agentId);
    work.change({ type: "ticket", draft: { ...draft, dependsOn: [1] } });
    store.addProject({ agentId: "dev", project: privateSpace("dev") }, folder);
    const owner = { agentId, project: store.access.current(agentId) };
    const input = {
      ...request,
      ...owner,
      thread: store.newChat(owner),
      text: "Update TASK-1 and TASK-2",
    };
    provider.mockImplementationOnce(({ prompt, response }) => {
      expect(prompt).toContain(draft.description);
      return Promise.resolve(
        response.parse({
          reply: "Saved",
          memories: [],
          tickets: [],
          approvalTitle: null,
          workflow: null,
          tool: {
            name: "update_tickets",
            changes: [
              change,
              { ...change, key: "TASK-2", title: null, description: "Second" },
            ],
          },
        }),
      );
    });
    chat.sendMessage(input);
    await idle();
    expect(work.tickets.get(1)).toMatchObject({
      title: change.title,
      description: draft.description,
      agentId: "dev",
      project: privateSpace("dev"),
      status: "backlog",
      activity: [{ kind: "assignment", authorId: agentId, toId: "dev" }],
    });
    expect(work.tickets.get(2)).toMatchObject({
      description: "Second",
      title: draft.title,
      dependsOn: [1],
    });
    expect([...work.queuedJobs()]).toEqual([]);
    expect(store.chat(owner, input.thread).turns[0]!.steps).toMatchObject([
      { updatedTicketIds: [1, 2] },
    ]);
    chat.sendMessage(input);
    expect(provider).toHaveBeenCalledTimes(1);
    expect(work.tickets.count()).toBe(2);
  },
);

it.each(["lead", "dev"])(
  "lets %s create, reuse, replace and detach a goal without moving the backlog",
  async (agentId) => {
    const { chat, work, idle, request, provider, last } = fixture(agentId);
    async function respond(text: string, fields: object) {
      provider.mockImplementationOnce(({ response }) =>
        Promise.resolve(
          response.parse({
            reply: "Saved",
            tickets: [],
            memories: [],
            workflow: null,
            approvalTitle: null,
            tool: null,
            ...fields,
          }),
        ),
      );
      chat.sendMessage({
        ...request,
        text,
        id: "turn-" + provider.mock.calls.length,
      });
      await idle();
      expect(last().status).toBe("complete");
    }

    await respond("Create a goal called Public beta.", {
      tool: { name: "update_tickets", changes: { goal: "Public beta" } },
    });
    expect(work.tickets.count()).toBe(1);
    const beta = work.tickets.goals()[0]!;
    expect(beta.name).toBe("Public beta");
    await respond("Create a beta test ticket for the same goal.", {
      tickets: [
        {
          title: "Test",
          description: "",
          agentId: null,
          backlog: true,
          after: [],
          goal: " PUBLIC  beta ",
        },
      ],
    });
    expect(work.tickets.get(2).goalId).toBe(beta.id);

    const edit = { ...change, title: null, agentId: null };
    await respond("Put TASK-1 and TASK-2 under Launch.", {
      tool: {
        name: "update_tickets",
        changes: [
          { ...edit, goal: "Launch" },
          { ...edit, key: "TASK-2", goal: "launch" },
        ],
      },
    });
    const launch = work.tickets.get(1).goalId;
    expect(work.tickets.goalName(launch!)).toBe("Launch");
    expect(work.tickets.get(2).goalId).toBe(launch);
    await respond("Rename TASK-1 and detach TASK-2 from its goal.", {
      tool: {
        name: "update_tickets",
        changes: [
          { ...edit, title: "Release notes" },
          { ...edit, key: "TASK-2", goal: "" },
        ],
      },
    });
    expect(work.tickets.get(1)).toMatchObject({
      title: "Release notes",
      goalId: launch,
    });
    expect(work.tickets.get(2).goalId).toBeNull();
    expect(work.tickets.goals()).toHaveLength(2);
    expect(work.tickets.list().every((t) => t.status === "backlog")).toBe(true);
    expect([...work.queuedJobs()]).toEqual([]);
    expect(provider).toHaveBeenCalledTimes(4);
  },
);

it("rolls back both ticket edits and goal creation when the last goal is invalid", async () => {
  const { work, send, idle, last } = fixture("dev");
  work.change({ type: "ticket", draft });
  const before = work.tickets.list();
  send({
    name: "update_tickets",
    changes: [
      { ...change, goal: "Release" },
      { ...change, key: "TASK-2", goal: "   " },
    ],
  });
  await idle();
  expect(last()).toMatchObject({ status: "ticketConflict", reply: "" });
  expect(work.tickets.list()).toEqual(before);
  expect(work.tickets.goals()).toEqual([]);
});

it("shows the same goal and dependency status in the index, search and read until the blocker closes", async () => {
  const { work, provider, request, chat, idle, store } = fixture();
  store.addProject(address, "/hidden", "write", false);
  work.change({
    type: "ticket",
    draft: { ...task, agentId: "me", dependsOn: [1] },
    newGoal: "Public beta",
  });
  work.change({
    type: "ticket",
    draft: {
      ...draft,
      project: "/hidden",
      title: "Private issue",
      goalId: work.tickets.get(2).goalId,
    },
  });
  provider
    .mockImplementationOnce(({ bind }) => {
      bind("board");
      return Promise.resolve({
        reply: "Searching",
        tool: { name: "search_tickets" as const, query: "BETA", offset: 0 },
      });
    })
    .mockResolvedValueOnce({
      reply: "Reading",
      tool: { name: "read_tickets", keys: ["TASK-2"] },
    })
    .mockResolvedValueOnce({ reply: "Found one ticket." });
  chat.sendMessage(request);
  await idle();

  const context = (index: number): unknown =>
    JSON.parse(provider.mock.calls[index]![0].prompt.split("\n").at(-1)!);
  const waiting = { key: "TASK-2", goal: "Public beta", status: "waiting" };
  expect(context(0)).toMatchObject({
    work: { ticketCount: 2, ticketIndex: [waiting, { key: "TASK-1" }] },
  });
  expect(context(1)).toMatchObject({
    toolResults: [{ result: { items: [waiting] } }],
  });
  expect(context(2)).toMatchObject({ toolResults: [{ result: [waiting] }] });
  for (const [turn] of provider.mock.calls)
    expect(turn.prompt).not.toContain("Private issue");

  expect(work.tickets.get(2).status).toBe("todo");
  work.change({
    type: "ticket",
    current: work.tickets.get(1),
    draft: { ...draft, status: "done" },
  });
  chat.sendMessage({ ...request, id: "after", text: "What is ready now?" });
  await idle();
  expect(context(3)).toMatchObject({
    work: { ticketIndex: [{ ...waiting, status: "todo" }, { status: "done" }] },
  });
});

it("loads omitted descriptions once and keeps the original revision across the extra call", async () => {
  const { work, provider, request, chat, idle, last } = fixture();
  for (let i = 0; i < 3; i++)
    work.change({
      type: "ticket",
      draft: { ...draft, description: "x".repeat(8000) },
    });
  provider
    .mockImplementationOnce((turn) => {
      expect(turn.prompt).not.toContain(draft.description);
      turn.bind("session");
      return Promise.resolve({
        reply: "Reading",
        tool: { name: "read_tickets", keys: ["TASK-1"] },
      });
    })
    .mockImplementationOnce((turn) => {
      expect(turn.sessionId).toBe("session");
      expect(turn.prompt).toContain(draft.description);
      work.change({
        type: "ticket",
        current: work.tickets.get(1),
        draft: { ...draft, title: "User edit" },
      });
      turn.onReply?.("Saved");
      return Promise.resolve({
        reply: "Saved",
        tool: { name: "update_tickets", changes: [change] },
      });
    });
  chat.sendMessage(request);
  await idle();
  expect(last()).toMatchObject({ status: "ticketConflict", reply: "" });
  expect(work.tickets.get(1).title).toBe("User edit");
  expect(provider).toHaveBeenCalledTimes(2);
});

it.each([
  { key: "TASK-1" },
  { key: "TASK-2", agentId: "unknown" },
  { key: "TASK-2", status: "running" },
  { key: "TASK-3" },
])("rolls back the entire batch for an invalid edit %o", async (patch) => {
  const { work, send, store, idle, last } = fixture();
  work.change({ type: "ticket", draft });
  store.addProject(address, "/hidden", "write", false);
  work.change({
    type: "ticket",
    draft: { ...draft, project: "/hidden", description: "Hidden issue" },
  });
  const before = work.tickets.list();
  send({ name: "update_tickets", changes: [change, { ...change, ...patch }] });
  await idle();
  expect(last()).toMatchObject({ status: "ticketConflict", reply: "" });
  expect(work.tickets.list()).toEqual(before);
});

it("does not allow read-only chats to create goals, dispatch or remove tasks", async () => {
  const { store, provider, work, chat, idle, folder } = fixture();
  store.addProject(address, folder, "read");
  const owner = { ...address, project: folder };
  const thread = store.newChat(owner);
  provider
    .mockResolvedValueOnce({
      reply: "Created",
      tool: { name: "update_tickets", changes: { goal: "Release" } },
    })
    .mockResolvedValueOnce({
      reply: "Created a ticket",
      tickets: [{ ...draft, goal: "Release" }],
    })
    .mockResolvedValueOnce({
      reply: "Started",
      tool: {
        name: "update_tickets",
        changes: [{ ...change, status: "todo" }],
      },
    })
    .mockResolvedValueOnce({
      reply: "Deleted",
      tool: { name: "delete_tickets", keys: ["TASK-1"] },
    });
  for (const id of ["goal", "proposal", "start", "delete"]) {
    chat.sendMessage({ ...owner, thread, id, text: id });
    await idle();
  }
  expect(store.chat(owner, thread).turns.map((t) => t.status)).toEqual([
    "ticketConflict",
    "ticketConflict",
    "ticketConflict",
    "ticketConflict",
  ]);
  expect(work.tickets.goals()).toEqual([]);
  expect(work.tickets.count()).toBe(1);
  expect(work.tickets.get(1)).toMatchObject(draft);
});

it("deletes only the confirmed selection, preserves the transcript and never recycles TASK numbers", async () => {
  const { work, provider, chat, idle, confirm, request, last } = fixture("dev");
  provider.mockResolvedValueOnce({ reply: "Removed", tool: remove });
  const attached = { ...request, ticketIds: [1] };
  chat.sendMessage(attached);
  const id = await confirm();
  expect(() => chat.requests.decide(id, "always")).toThrow();
  expect(work.tickets.count()).toBe(1);
  chat.requests.decide(id, "once");
  await idle();
  expect(last()).toMatchObject({
    status: "complete",
    steps: [{ kind: "ticketsDeleted", detail: "TASK-1" }],
  });
  expect(work.tickets.count()).toBe(0);
  chat.sendMessage(attached);
  expect(provider).toHaveBeenCalledTimes(1);
  work.change({ type: "ticket", draft });
  expect(work.tickets.list().map((t) => t.id)).toEqual([2]);
});

it.each(["linked", "comment", "cancel"])(
  "protects the original ticket on delete when %s",
  async (reason) => {
    const { work, send, confirm, chat, idle, last } = fixture();
    send(remove);
    const id = await confirm();
    if (reason === "linked")
      work.change({ type: "ticket", draft: { ...draft, dependsOn: [1] } });
    if (reason === "comment")
      work.change({
        type: "comment",
        current: work.tickets.get(1),
        position: 0,
        text: "Wait!",
      });
    chat.requests.decide(id, reason === "cancel" ? "deny" : "once");
    await idle();
    expect(last()).toMatchObject({
      reply: "",
      status:
        reason === "linked"
          ? "ticketLinked"
          : reason === "cancel"
            ? "deleteCancelled"
            : "ticketConflict",
    });
    expect(work.tickets.get(1)).toMatchObject(draft);
  },
);

it("ignores a late worker result when a paused ticket has already been removed", async () => {
  const { work, store, chat, send, confirm, idle } = fixture();
  work.change({ type: "ticket", current: work.tickets.get(1), draft: task });
  const [job] = work.queuedJobs();
  const worker = jobRequest(job!);
  store.start(worker, "codex", job);
  work.change({ type: "pauseTicket", current: work.tickets.get(1) });
  send(remove);
  chat.requests.decide(await confirm(), "once");
  await idle();
  store.finish(
    worker,
    "complete",
    { reply: "Too late", outcome: "done", tickets: [task] },
    job,
  );
  expect(work.tickets.count()).toBe(0);
});

function finishWithEdits(
  changes: Extract<AgentAnswer["tool"], { name: "update_tickets" }>["changes"],
) {
  return answerFormats.ticket.parse({
    outcome: "done",
    reply: "Updated the brief",
    handoffTo: null,
    askAgentId: null,
    tickets: [],
    question: null,
    tool: { name: "update_tickets", changes },
  });
}

it("assigns an existing ticket to the owner during a worker turn without queueing the owner", async () => {
  const { work, provider, dispatch, idle } = setup();
  work.change({ type: "ticket", draft });
  work.change({ type: "ticket", draft: task });
  provider.mockResolvedValueOnce(
    finishWithEdits([{ ...change, agentId: "me", status: "todo" }]),
  );
  dispatch.tick();
  await idle();
  dispatch.tick();
  expect(work.tickets.get(1)).toMatchObject({
    agentId: "me",
    status: "todo",
    activity: [{ kind: "assignment", authorId: "dev", toId: "me" }],
  });
  expect(work.tickets.get(2).status).toBe("done");
  expect(provider).toHaveBeenCalledTimes(1);
});

it.each(["ticket", "workflow"] as const)(
  "creates a standalone goal from a %s without creating another ticket",
  async (kind) => {
    const { work, provider, dispatch, idle } = setup();
    const changes = { goal: "Public beta" };
    if (kind === "ticket") {
      provider.mockResolvedValueOnce(finishWithEdits(changes));
      dispatch.change({ type: "ticket", draft: task });
    } else {
      provider.mockResolvedValueOnce(
        answerFormats.workflow.parse({
          outcome: "done",
          reply: "Created the goal",
          tickets: [],
          tool: { name: "update_tickets", changes },
        }),
      );
      work.change({
        type: "workflow",
        draft: { ...flow, steps: [flow.steps[1]!] },
        enabled: false,
      });
      dispatch.change({ type: "run", current: work.flows.get(1) });
    }
    await idle();
    expect(work.tickets.goals()).toEqual([{ id: 1, name: changes.goal }]);
    expect(work.tickets.count()).toBe(kind === "ticket" ? 1 : 0);
    if (kind === "ticket") expect(work.tickets.get(1).status).toBe("done");
    else expect(work.runs.get(1).status).toBe("complete");
  },
);

it("retries an interrupted message but does not replay it when starting from backlog", async () => {
  const { work, provider, dispatch, idle } = setup();
  work.change({ type: "ticket", draft: { ...task, agentId: "me" } });
  const text = "@dev Move this to backlog";
  provider
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValueOnce(
      finishWithEdits([{ ...change, agentId: null, status: "backlog" }]),
    )
    .mockResolvedValueOnce({ reply: "Checked", outcome: "done" });
  dispatch.change({
    type: "comment",
    current: work.tickets.get(1),
    position: 0,
    text,
    mentions: [{ agentId: "dev", name: "dev", start: 0 }],
    recipientId: "dev",
  });
  await idle();
  dispatch.change({ type: "resumeTicket", current: work.tickets.get(1) });
  await idle();
  const parked = work.tickets.get(1);
  expect(parked.status).toBe("backlog");
  dispatch.change({ type: "queue", tickets: [parked] });
  await idle();
  expect(
    provider.mock.calls.map(([turn]): unknown =>
      JSON.parse(turn.prompt.split("\n").at(-1)!),
    ),
  ).toMatchObject([{ user: text }, { user: text }, { user: "TASK-1" }]);
  expect(work.tickets.get(1).status).toBe("done");
});

it("returns the same enriched assignment to backlog without completing it or restarting work", async () => {
  const { work, provider, dispatch, idle, store } = setup();
  work.change({ type: "ticket", draft: task });
  work.change({ type: "ticket", draft: { ...task, dependsOn: [1] } });
  const edit = {
    ...change,
    goal: "Release",
    description: "Check both channels",
    status: "backlog",
    agentId: null,
  };
  provider.mockImplementationOnce(() => {
    work.change({
      type: "comment",
      current: work.tickets.get(1),
      position: 0,
      text: "Keep both channels",
    });
    return Promise.resolve(finishWithEdits([edit]));
  });
  dispatch.tick();
  await idle();
  dispatch.tick();
  const saved = work.tickets.get(1);
  expect(saved).toMatchObject({
    status: "backlog",
    title: edit.title,
    description: edit.description,
    agentId: task.agentId,
    resultTurn: null,
    activity: [
      { authorId: null, text: "Keep both channels" },
      { authorId: "dev", text: "Updated the brief" },
    ],
  });
  expect(saved.completedAt).toBeUndefined();
  expect(work.tickets.goals()).toEqual([{ id: saved.goalId, name: "Release" }]);
  expect(work.tickets.count()).toBe(2);
  expect([...work.queuedJobs()]).toEqual([]);
  expect(provider).toHaveBeenCalledTimes(1);
  expect(store.chat(saved.chat!, saved.chat!.thread).turns[0]).toMatchObject({
    status: "complete",
    steps: [{ updatedTicketIds: [1] }],
  });
});

it.each(["ready", "review", "merge", "blocked", "todo", "done", null])(
  "settles the assignment with the requested board status %s",
  async (status) => {
    const { work, provider, dispatch, idle } = setup();
    const previous = work.statuses();
    work.change({
      type: "statuses",
      previous,
      statuses: [...previous, { id: "ready", label: "Ready" }],
    });
    work.change({ type: "ticket", draft: task });
    provider.mockResolvedValueOnce(finishWithEdits([{ ...change, status }]));
    dispatch.tick();
    await idle();
    const saved = work.tickets.get(1);
    expect(saved).toMatchObject({
      title: change.title,
      status: status ?? "done",
      description: task.description,
    });
    expect(Boolean(saved.resultTurn)).toBe(saved.status === "done");
    expect([...work.queuedJobs()]).toHaveLength(status === "todo" ? 1 : 0);
  },
);

it.each([
  { status: "running" },
  { status: "question" },
  { status: "consulting" },
  { status: "waiting" },
  { status: "unknown" },
  { agentId: "lead" },
  { agentId: "me", status: "todo" },
  { agentId: "lead", status: "review" },
])(
  "rejects the whole batch for a forbidden completion edit %o",
  async (patch) => {
    const { work, provider, dispatch, idle, store } = setup();
    work.change({ type: "ticket", draft: task });
    work.change({ type: "ticket", draft });
    provider.mockResolvedValueOnce(
      finishWithEdits([
        { ...change, key: "TASK-2" },
        { ...change, status: "backlog", ...patch },
      ]),
    );
    dispatch.tick();
    await idle();
    const saved = work.tickets.get(1);
    expect(saved).toMatchObject({ ...task, status: "blocked" });
    expect(work.tickets.get(2)).toMatchObject(draft);
    expect(store.chat(saved.chat!, saved.chat!.thread).turns[0]!.status).toBe(
      "ticketConflict",
    );
  },
);

it("keeps another worker’s running ticket locked", async () => {
  const { work, store, provider, dispatch, idle } = setup();
  work.change({ type: "ticket", draft: task });
  work.change({ type: "ticket", draft: { ...task, agentId: "lead" } });
  const [first] = work.queuedJobs();
  store.start(jobRequest(first!), "codex", first);
  provider.mockResolvedValueOnce(
    finishWithEdits([{ ...change, status: "backlog" }]),
  );
  dispatch.tick();
  await idle();
  expect(work.tickets.get(1)).toMatchObject({ ...task, status: "running" });
  expect(work.tickets.get(2).status).toBe("blocked");
});

it("prevents a worker in a writable folder from editing an assignment from a read-only project", async () => {
  const { work, store, provider, dispatch, idle } = setup();
  const project = "/read-only";
  store.addProject(address, project, "read", false);
  work.change({ type: "ticket", draft: { ...task, project } });
  provider.mockResolvedValueOnce(
    finishWithEdits([{ ...change, status: "backlog" }]),
  );
  dispatch.tick();
  await idle();
  const saved = work.tickets.get(1);
  expect(saved).toMatchObject({ ...task, status: "blocked", project });
  expect(store.chat(saved.chat!, saved.chat!.thread).turns[0]!.status).toBe(
    "ticketConflict",
  );
});

it("rolls back a worker edit when the underlying input changes during the turn", async () => {
  const { work, provider, dispatch, idle } = setup();
  work.change({ type: "ticket", draft: { ...task, status: "done" } });
  work.change({ type: "ticket", draft: { ...task, dependsOn: [1] } });
  provider.mockImplementationOnce(() => {
    work.change({
      type: "ticket",
      current: work.tickets.get(1),
      draft: { ...task, status: "done", title: "Revised" },
    });
    return Promise.resolve(
      finishWithEdits([{ ...change, key: "TASK-2", status: "backlog" }]),
    );
  });
  dispatch.tick();
  await idle();
  expect(work.tickets.get(2)).toMatchObject({ ...task, status: "blocked" });
  expect(work.tickets.get(1).title).toBe("Revised");
});

it("returns the running assignment to the owner in review without losing the worker chat or starting another job", async () => {
  const { work, provider, dispatch, idle } = setup();
  provider.mockResolvedValueOnce(
    finishWithEdits([{ ...change, agentId: "me", status: "review" }]),
  );
  dispatch.change({ type: "ticket", draft: task });
  await idle();
  dispatch.tick();
  expect(work.tickets.get(1)).toMatchObject({
    agentId: "me",
    status: "review",
    chat: { agentId: "dev" },
    activity: [{ authorId: "dev", text: "Updated the brief" }],
  });
  expect(provider).toHaveBeenCalledTimes(1);
});

it("returns the blockers of an invalid batch without applying any part of it and accepts a corrected order", async () => {
  const { provider, chat, work, request, idle, last } = fixture();
  work.change({ type: "ticket", draft: { ...draft, dependsOn: [1] } });
  const parent = { ...change, status: "done", agentId: null };
  const child = { ...parent, key: "TASK-2" };
  const update = (changes: (typeof parent)[]) => ({
    reply: "Ready",
    tool: { name: "update_tickets" as const, changes },
  });
  provider
    .mockResolvedValueOnce(update([{ ...parent, status: "backlog" }, child]))
    .mockImplementationOnce(({ prompt }) => {
      expect(prompt).toContain("unfinished_dependencies");
      expect(prompt).toContain("TASK-1");
      expect(work.tickets.get(1).title).toBe(draft.title);
      return Promise.resolve(update([parent, child]));
    });
  chat.sendMessage({
    ...request,
    text: "Complete TASK-2 and its dependency TASK-1",
  });
  await idle();
  expect(provider).toHaveBeenCalledTimes(2);
  expect(last().status).toBe("complete");
  expect(work.tickets.list().map((ticket) => ticket.status)).toEqual([
    "done",
    "done",
  ]);
});
