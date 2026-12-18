import { expect, it } from "vitest";
import { ticketLimits } from "#shared/work/tickets";
import { privateSpace } from "#shared/workspace/locations";
import { SessionUnavailable } from "../providers/contract";
import { address, answer, flow, setup, task } from "./work-fixture";

it("keeps a proposed workflow paused and never saves a partially invalid batch", async () => {
  const { chat, work, store, provider, idle } = setup();
  const request = {
    ...address,
    id: "one",
    text: "Plan",
    thread: store.newChat(address),
  };
  provider.mockResolvedValueOnce({
    ...answer,
    tickets: [task, { ...task, agentId: "unknown" }],
    workflow: flow,
  });
  chat.sendMessage(request);
  await idle();
  expect(store.conversations.transcript(request).turns[0]?.status).toBe(
    "resultRejected",
  );
  expect(work.tickets.list()).toEqual([]);
  expect(work.flows.list()).toEqual([]);
  provider.mockResolvedValueOnce({
    ...answer,
    tickets: [task],
    workflow: flow,
  });
  chat.sendMessage({ ...request, id: "two" });
  await idle();
  expect(work.tickets.get(1).status).toEqual("backlog");
  expect(work.flows.get(1).next).toBeNull();
});

it("rolls back earlier ticket proposals when a workflow has a blank step", async () => {
  const { chat, work, store, provider, idle } = setup();
  const thread = store.newChat(address);
  provider.mockResolvedValueOnce({
    ...answer,
    tickets: [task],
    workflow: {
      ...flow,
      steps: [...flow.steps, { ...flow.steps[0]!, prompt: "   " }],
    },
  });
  chat.sendMessage({ ...address, thread, id: "invalid", text: "Plan" });
  await idle();
  expect(store.chat(address, thread).turns[0]?.status).toBe("resultRejected");
  expect(work.tickets.count()).toBe(0);
  expect(work.flows.list()).toEqual([]);
});

it("lets a custom project manager queue To do tickets while assigned backlog stays idle", async () => {
  const { store, chat, work, provider, dispatch, idle } = setup();
  store.change({
    type: "addAgent",
    agent: { id: "pm", name: "Sam", instructions: "Project manager" },
    teamId: "one",
  });
  const pm = { project: privateSpace("pm"), agentId: "pm" };
  provider
    .mockResolvedValueOnce({
      ...answer,
      tickets: [
        { ...task, backlog: false },
        { ...task, title: "Later" },
        { ...task, agentId: null },
      ],
    })
    .mockResolvedValueOnce({ ...answer, outcome: "done" });
  const thread = store.newChat(pm);
  chat.sendMessage({
    ...pm,
    thread,
    text: "Create three tickets and start the first one now.",
    id: "plan",
  });
  await idle();
  expect(work.tickets.get(1)).toMatchObject({ status: "todo", agentId: "dev" });
  expect(work.tickets.get(3)).toMatchObject({
    status: "backlog",
    agentId: null,
  });
  dispatch.tick();
  await idle();
  dispatch.tick();
  expect(work.tickets.get(1).status).toBe("done");
  expect(work.tickets.get(2)).toMatchObject({
    status: "backlog",
    agentId: "dev",
  });
  await idle();
  expect(work.tickets.get(1).report?.state).toBe("sent");
  expect(provider).toHaveBeenCalledTimes(3);
  chat.sendMessage({ ...pm, thread, text: "What did they find?", id: "recap" });
  await idle();
  const recap = provider.mock.calls.at(-1)![0].prompt;
  const context: unknown = JSON.parse(recap.split("\n").at(-1)!);
  expect(context).toMatchObject({
    work: { results: [{ key: "TASK-1", report: answer.reply }] },
  });
  chat.sendMessage({
    ...pm,
    thread: store.newChat(pm),
    text: "Hello",
    id: "other",
  });
  await idle();
  const other: unknown = JSON.parse(
    provider.mock.calls.at(-1)![0].prompt.split("\n").at(-1)!,
  );
  expect(other).toMatchObject({ work: { results: [] } });
});

it("allows any teammate to plan workflows without sharing private instructions", async () => {
  const { store, chat, provider, work, idle } = setup();
  store.change({
    type: "editAgent",
    agentId: "dev",
    profile: {
      name: "Juan",
      avatarIndex: 1,
      jobTitle: " Office Manager ",
      instructions: "Private coding preferences",
    },
  });
  chat.sendMessage({
    ...address,
    id: "lead",
    thread: store.newChat(address),
    text: "Who is available?",
  });
  await idle();
  const prompt = provider.mock.calls[0]![0].prompt;
  expect(prompt).toContain('"jobTitle":"Office Manager"');
  expect(prompt).not.toContain("Private coding preferences");
  const dev = { agentId: "dev", project: privateSpace("dev") };
  provider.mockResolvedValueOnce({ ...answer, workflow: flow });
  chat.sendMessage({
    ...dev,
    id: "dev",
    thread: store.newChat(dev),
    text: "Plan",
  });
  await idle();
  expect(provider.mock.calls[1]![0].prompt).toContain(
    "Private coding preferences",
  );
  expect(work.flows.list()).toHaveLength(1);
  store.change({
    type: "editAgent",
    agentId: "dev",
    profile: { name: "Juan", avatarIndex: 1, jobTitle: "" },
  });
  expect(store.checkAddress(dev).jobTitle).toBeUndefined();
  expect(store.checkAddress(dev).instructions).toBe(
    "Private coding preferences",
  );
});

it("publishes only recorded activity to the office and the working agent's chat", async () => {
  const { store, chat, provider, changed, idle } = setup();
  const dev = { agentId: "dev", project: privateSpace("dev") };
  provider.mockImplementationOnce((turn) => {
    for (let i = 0; i < 165; i++)
      turn.activity({ kind: "read", detail: String(i) });
    return Promise.resolve(answer);
  });
  const thread = store.newChat(dev);
  chat.sendMessage({ ...dev, thread, id: "busy", text: "Read" });
  await idle();
  const steps = store.chat(dev, thread).turns[0]!.steps;
  expect(steps).toHaveLength(160);
  // One notification per stored step, plus start and completion.
  const topics = changed.mock.calls.flat();
  expect(topics.filter((topic) => topic === "activity")).toHaveLength(
    steps.length + 2,
  );
  expect(topics.filter((topic) => topic === "chat:dev")).toHaveLength(
    steps.length + 2,
  );
  expect(topics).not.toContain("chat:lead");
});

it("recovers a missing native session with history once, without re-sending a started action", async () => {
  const { store, chat, idle, provider, changed } = setup();
  const thread = store.newChat(address);
  const send = (id: string) =>
    chat.sendMessage({ ...address, thread, id, text: id });
  provider
    .mockImplementationOnce((turn) => {
      turn.bind("original");
      turn.activity({ kind: "command", detail: "" });
      return Promise.resolve(answer);
    })
    .mockRejectedValueOnce(new SessionUnavailable())
    .mockImplementationOnce((turn) => {
      turn.bind("replacement");
      return Promise.resolve(answer);
    })
    .mockRejectedValueOnce(new Error("command interrupted"));
  send("first");
  await idle();
  expect(changed.mock.calls[1]).toEqual(["chat:lead", "activity"]);
  send("second");
  await idle();
  send("third");
  await idle();
  expect(provider.mock.calls.map(([turn]) => turn.sessionId)).toEqual([
    undefined,
    "original",
    undefined,
    "replacement",
  ]);
  expect(provider.mock.calls[1]![0].prompt).not.toContain(
    "conversationHandoff",
  );
  expect(provider.mock.calls[2]![0].prompt).toContain(
    '"conversationHandoff":[{"user":"first","assistant":"Prepared"}]',
  );
  expect(store.chat(address, thread).turns.map((turn) => turn.status)).toEqual([
    "complete",
    "complete",
    "failed",
  ]);
});

it("keeps historical references outside the latest ticket index without duplicating attachments", async () => {
  const { store, work, chat, idle, provider } = setup();
  for (let id = 1; id <= 102; id++) {
    work.change({
      type: "ticket",
      draft: { ...task, title: "Release " + id, status: "backlog" },
    });
  }
  chat.sendMessage({
    ...address,
    id: "query",
    thread: store.newChat(address),
    text: "TASK-1, task-2, TASK-2, TASK-999",
    ticketIds: [1],
  });
  await idle();
  const prompt = provider.mock.calls[0]![0].prompt;
  const { work: context } = JSON.parse(prompt.split("\n").at(-1)!) as {
    work: {
      ticketCount: number;
      ticketIndex: unknown[];
      details: { key: string }[];
    };
  };
  expect(context.ticketCount).toBe(102);
  expect(context.ticketIndex).toHaveLength(ticketLimits.proposals);
  expect(prompt).not.toContain("Release 70");
  expect(context.details.map(({ key }) => key)).toEqual(["TASK-1", "TASK-2"]);
});
