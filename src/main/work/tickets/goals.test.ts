import { expect, it } from "vitest";
import { WorkspaceStore } from "../../db/workspace-store";
import { setup, task } from "../work-fixture";

const draft = { ...task, status: "backlog" };

it("reuses a named goal across tickets and remembers it after detaching and restarting", () => {
  const { work, store, path } = setup();
  work.change({ type: "ticket", draft, newGoal: "  Public   beta " });
  const first = work.tickets.get(1);
  work.change({ type: "ticket", draft, newGoal: "PUBLIC BETA" });
  work.change({
    type: "ticket",
    current: first,
    draft: { ...draft, goalId: null },
  });
  store.db.close();
  const reopened = new WorkspaceStore(path);
  try {
    expect(reopened.work.board().goals).toEqual([
      { id: first.goalId, name: "Public beta" },
    ]);
    expect(reopened.work.tickets.get(1).goalId).toBeNull();
    expect(reopened.work.tickets.get(2).goalId).toBe(first.goalId);
  } finally {
    reopened.db.close();
  }
});

it("never leaves an orphan goal after invalid links, stale saves or missing targets", () => {
  const { work } = setup();
  work.change({ type: "ticket", draft });
  const current = work.tickets.get(1);
  work.change({
    type: "ticket",
    current,
    draft: { ...draft, title: "Edited" },
  });
  expect(() =>
    work.change({ type: "ticket", current, draft, newGoal: "Stale" }),
  ).toThrow();
  expect(() =>
    work.change({
      type: "ticket",
      draft: { ...draft, dependsOn: [999] },
      newGoal: "Rollback",
    }),
  ).toThrow();
  expect(() => work.change({ type: "ticket", draft, newGoal: "  " })).toThrow();
  expect(() =>
    work.change({ type: "ticket", draft: { ...draft, goalId: 999 } }),
  ).toThrow();
  expect(work.board().goals).toEqual([]);
  expect(work.tickets.count()).toBe(1);
});

it("gives a worker its goal without importing another discussion into the plan", async () => {
  const { work, dispatch, provider, idle } = setup();
  work.change({ type: "ticket", draft, newGoal: "Public beta" });
  const current = work.tickets.get(1);
  work.change({
    type: "comment",
    current,
    position: 0,
    text: "Separate planning note",
  });
  dispatch.change({
    type: "ticket",
    draft: { ...task, goalId: current.goalId },
  });
  await idle();
  const prompt = provider.mock.calls[0]![0].prompt;
  const context: unknown = JSON.parse(prompt.split("\n").at(-1)!);
  expect(context).toMatchObject({
    work: { details: [{ goal: "Public beta" }] },
  });
  expect(context).not.toHaveProperty("work.planTickets");
  expect(context).not.toHaveProperty("work.ticketIndex");
  expect(prompt).not.toContain("Separate planning note");
});
