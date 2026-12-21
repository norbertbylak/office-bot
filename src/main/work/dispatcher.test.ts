import { expect, it } from "vitest";
import { privateSpace } from "#shared/workspace/locations";
import { WorkspaceStore } from "../db/workspace-store";
import { ticketJob } from "./job";
import { address, answer, flow, setup, task } from "./work-fixture";

it("queues a chat batch only once and starts the next ticket while a PR awaits review", async () => {
  const { store, work, chat, dispatch, provider, idle } = setup();
  provider
    .mockResolvedValueOnce({
      ...answer,
      tickets: [
        { ...task, backlog: true },
        { ...task, title: "Docs", backlog: true },
      ],
      workflow: flow,
    })
    .mockResolvedValueOnce({
      ...answer,
      outcome: "review",
      reply: "Ready for [review](https://github.com/demo/app/pull/42).",
    })
    .mockResolvedValueOnce({ ...answer, outcome: "done" });
  const request = {
    ...address,
    id: "one",
    thread: store.newChat(address),
    text: "Plan",
  };
  chat.sendMessage(request);
  await idle();
  chat.sendMessage(request);
  expect(work.flows.get(1).next).toBeNull();
  const tickets = work.tickets.list();
  expect(tickets.map((t) => t.status)).toEqual(["backlog", "backlog"]);
  dispatch.change({ type: "queue", tickets });
  dispatch.tick();
  expect(() => dispatch.change({ type: "queue", tickets })).toThrow();
  await idle();
  expect(provider).toHaveBeenCalledTimes(2);
  expect(work.tickets.get(1)).toMatchObject({
    status: "review",
    description: "Check the artifact\n\nhttps://github.com/demo/app/pull/42",
  });
  dispatch.tick();
  await idle();
  expect(work.tickets.get(2).status).toBe("done");
  expect(store.chat(address).thread).toBe(request.thread);
  expect(
    store.conversations.transcript(work.tickets.get(1).chat!).turns[0]
      ?.ticketIds,
  ).toEqual([1]);
  expect(provider).toHaveBeenCalledTimes(3);
});

it("defers work only for the agent chatting and releases their queue after the turn", async () => {
  const { store, work, chat, dispatch, provider, idle } = setup();
  chat.sendMessage({
    ...address,
    id: "busy",
    thread: store.newChat(address),
    text: "Hello",
  });
  for (const agentId of ["lead", "dev", "dev"]) {
    work.change({ type: "ticket", draft: { ...task, agentId } });
  }
  provider.mockResolvedValue({ ...answer, outcome: "done" });
  dispatch.tick();
  expect(work.tickets.get(1).status).toBe("todo");
  expect(work.tickets.get(2).status).toBe("running");
  expect(work.tickets.get(3).status).toBe("todo");
  await idle();
  dispatch.tick();
  await idle();
  expect(work.tickets.list().map((ticket) => ticket.status)).toEqual([
    "done",
    "done",
    "done",
  ]);
});

it("rolls back stale batch commands and rejects a different attachment on retry", () => {
  const { store, work } = setup();
  const draft = { ...task, status: "backlog" };
  work.change({ type: "ticket", draft });
  work.change({ type: "ticket", draft });
  const tickets = work.tickets.list();
  work.change({ type: "ticket", draft, current: work.tickets.get(1) });
  expect(() => work.change({ type: "queue", tickets })).toThrow();
  expect(work.tickets.get(2).status).toBe("backlog");
  const request = {
    ...address,
    id: "one",
    thread: store.newChat(address),
    text: "Read",
    ticketIds: [1],
  };
  expect(store.start(request, "codex")).toBe(true);
  expect(() => store.start({ ...request, ticketIds: [2] }, "codex")).toThrow();
  expect(() =>
    store.start({ ...request, id: "two", ticketIds: [999] }, "codex"),
  ).toThrow();
});

it("does not execute in a different workspace or replay an interrupted ticket on restart", () => {
  const { store, work, dispatch, provider, path } = setup();
  store.addProject(address, "/moved");
  work.change({ type: "workflow", draft: flow, enabled: false });
  store.access.change({
    kind: "agent",
    agentId: address.agentId,
    project: "/moved",
    level: "none",
  });
  dispatch.change({ type: "run", current: work.flows.get(1) });
  expect(work.runs.get(1).status).toBe("workspace");
  expect(provider).not.toHaveBeenCalled();
  work.change({ type: "ticket", draft: task });
  const owner = { agentId: "dev", project: privateSpace("dev") };
  store.start(
    { ...owner, thread: "job-thread", id: "one", text: "job" },
    "codex",
    ticketJob(work.tickets.get(1), store.access),
  );
  store.db.close();
  const reopened = new WorkspaceStore(path);
  try {
    expect(reopened.work.tickets.get(1).status).toBe("blocked");
    expect(
      reopened.conversations.transcript(reopened.work.tickets.get(1).chat!)
        .turns[0]?.status,
    ).toBe("interrupted");
  } finally {
    reopened.db.close();
  }
});

it("keeps a human edit made during a slow PR check and only advances on confirmed approval", async () => {
  const { work, check, dispatch } = setup();
  const draft = {
    ...task,
    status: "review",
    description: "See https://github.com/demo/app/pull/1.",
  };
  work.change({ type: "ticket", draft });
  check.mockRejectedValueOnce(new Error("offline"));
  await dispatch.poll();
  expect(work.tickets.get(1)).toMatchObject({
    syncError: true,
    status: "review",
  });
  check.mockResolvedValue("merge");
  const pending = dispatch.poll();
  work.change({
    type: "ticket",
    draft: { ...draft, status: "blocked" },
    current: work.tickets.get(1),
  });
  await pending;
  expect(work.tickets.get(1).status).toBe("blocked");
  work.change({ type: "ticket", draft });
  await dispatch.poll();
  expect(work.tickets.get(2).status).toBe("merge");
});

it.each(["merge", "offline"])(
  "keeps a concurrent comment when a PR check returns %s",
  async (result) => {
    const { work, check, dispatch } = setup();
    work.change({
      type: "ticket",
      draft: {
        ...task,
        status: "review",
        description: "https://github.com/demo/app/pull/42",
      },
    });
    if (result === "offline") check.mockRejectedValueOnce(new Error("offline"));
    else check.mockResolvedValueOnce("merge");
    const pending = dispatch.poll();
    work.change({
      type: "comment",
      current: work.tickets.get(1),
      position: 0,
      text: "Keep this note",
    });
    await pending;
    expect(work.tickets.get(1)).toMatchObject({
      status: result === "merge" ? "merge" : "review",
      syncError: result === "offline",
      activity: [{ text: "Keep this note" }],
    });
  },
);

it("never advances a review for ambiguous or removed links, and accepts a repeated link only once", async () => {
  const { work, check, dispatch } = setup();
  const link = "https://github.com/demo/app/pull/42";
  const draft = {
    ...task,
    status: "review",
    description: link + " and " + link + "1",
  };
  work.change({ type: "ticket", draft });
  await dispatch.poll();
  expect(check).not.toHaveBeenCalled();
  work.change({
    type: "ticket",
    current: work.tickets.get(1),
    draft: {
      ...draft,
      description: link + " [review](" + link + "#discussion)",
    },
  });
  check.mockResolvedValue("merge");
  const pending = dispatch.poll();
  expect(check).toHaveBeenCalledExactlyOnceWith(link);
  work.change({
    type: "ticket",
    current: work.tickets.get(1),
    draft: {
      ...draft,
      description: "See https://example.com/demo/app/pull/42",
    },
  });
  await pending;
  await dispatch.poll();
  expect(check).toHaveBeenCalledTimes(1);
  expect(work.tickets.get(1).status).toBe("review");
});
