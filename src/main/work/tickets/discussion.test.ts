import { realpathSync } from "node:fs";
import { dirname } from "node:path";
import { expect, it } from "vitest";
import { ownerReply } from "#shared/work/decision";
import { ticketLimits, type Ticket } from "#shared/work/tickets";
import { WorkspaceStore } from "../../db/workspace-store";
import { address, setup, task } from "../work-fixture";

const recipient = { agentId: "dev", name: "dev", start: 0 };

function ask(current: Ticket) {
  return {
    type: "askTicket" as const,
    text: "@dev Where is the change and is it needed?",
    mentions: [recipient],
    current,
    position: current.activity?.length ?? 0,
  };
}

it("returns the full reply to the owner without rerunning the completed assignment", async () => {
  const { work, store, dispatch, provider, idle, path } = setup();
  const reply = "Details. ".repeat(550) + "No change needed.";
  provider
    .mockResolvedValueOnce({ reply: "Original result", outcome: "done" })
    .mockImplementationOnce((turn) =>
      Promise.resolve(turn.response.parse({ reply })),
    );
  dispatch.change({ type: "ticket", draft: task });
  await idle();
  const done = work.tickets.get(1);
  const question = ask(done);
  dispatch.change(question);
  expect(() => dispatch.change(question)).toThrow();
  await idle();
  dispatch.tick();
  expect(provider).toHaveBeenCalledTimes(2);
  const turn = provider.mock.calls[1]![0];
  expect(turn.workspace).toMatchObject({
    fullAccess: false,
    readOnly: true,
    directory: provider.mock.calls[0]![0].workspace.directory,
  });
  expect(turn.workspace.desktop).toBeUndefined();
  expect(() => turn.response.parse({ reply, outcome: "done" })).toThrow();
  expect(JSON.parse(turn.prompt.split("\n").at(-1)!)).toMatchObject({
    user: question.text,
    readOnly: true,
    work: { ticket: { activity: done.activity } },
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
      "ask",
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

it("cannot wake a backlog, impersonate the owner or start work from a mention alone", () => {
  const { work } = setup();
  for (const status of ["backlog", "done"])
    work.change({ type: "ticket", draft: { ...task, status } });
  expect(() => work.change(ask(work.tickets.get(1)))).toThrow();
  const question = ask(work.tickets.get(2));
  expect(() => work.change(question, Date.now(), "lead")).toThrow();
  expect(() => work.change({ ...question, mentions: [] })).toThrow();
  expect(() => work.change({ ...question, text: "@dev " })).toThrow();
  const inline = {
    ...question,
    text: "See @dev",
    mentions: [{ ...recipient, start: 4 }],
  };
  expect(() => work.change(inline)).toThrow();
  work.change({ ...question, type: "comment" });
  expect(() => work.change(question)).toThrow();
  expect(work.tickets.get(2).status).toBe("done");
  expect([...work.queuedJobs()]).toEqual([]);
});

it("keeps a failed question read-only on retry and in the original project", async () => {
  const { store, path, work, dispatch, provider, idle } = setup();
  const project = realpathSync(dirname(path));
  store.addProject(address, project, "read", false);
  work.change({ type: "ticket", draft: { ...task, project, agentId: "me" } });
  provider
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValueOnce({ reply: "No changes." });
  const question = ask(work.tickets.get(1));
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
