import { expect, it } from "vitest";
import type { Ticket } from "#shared/work/tickets";
import { ticketGroups } from "./ticketGroups";

const ticket: Ticket = {
  id: 1,
  title: "First",
  description: "",
  status: "done",
  agentId: null,
  project: null,
  source: null,
  chat: null,
  note: "",
  syncError: false,
  version: 3,
};

it("orders Done by completion after filtering and keeps backlog in queue order", () => {
  const board = {
    tickets: [
      { ...ticket, id: 6, status: "backlog" },
      { ...ticket, id: 4 },
      { ...ticket, id: 3, title: "Check C", completedAt: 20 },
      { ...ticket, id: 2, title: "Check B", completedAt: 10 },
      { ...ticket, title: "A", agentId: "dev", completedAt: 30 },
      { ...ticket, id: 5, status: "backlog" },
    ],
    runs: [],
    workflows: [],
    statuses: [{ id: "done", label: "Done" }],
  };
  const filter = { search: "", agentId: "", done: true };
  const ids = (options: typeof filter) =>
    ticketGroups(board, options).groups.flatMap(({ items }) =>
      items.map(({ id }) => id),
    );

  expect(ids(filter)).toEqual([1, 3, 2, 4]);
  expect(ids({ ...filter, search: "check" })).toEqual([3, 2]);
  expect(ids({ ...filter, agentId: "-" })).toEqual([3, 2, 4]);
  expect(ids({ ...filter, done: false })).toEqual([5, 6]);
});

it("limits open and completed counts to the selected goal across unrelated plans", () => {
  const board = {
    tickets: [
      { ...ticket, goalId: 2, source: "one" },
      { ...ticket, id: 2, status: "todo", goalId: 2 },
      { ...ticket, id: 3, goalId: 1, source: "one" },
      { ...ticket, id: 4, status: "backlog" },
    ],
    runs: [],
    workflows: [],
    statuses: [{ id: "done", label: "Done" }],
  };
  const filter = { search: "", agentId: "", goalId: 2, done: false };
  const { open, completed, groups } = ticketGroups(board, filter);
  expect([open, completed]).toEqual([1, 1]);
  expect(groups.flatMap((group) => group.items.map((item) => item.id))).toEqual(
    [2],
  );
  expect(
    ticketGroups(board, { ...filter, done: true }).groups[0]?.items.map(
      (item) => item.id,
    ),
  ).toEqual([1]);
});

it("offers the last result by completion time only for the unfiltered empty queue", () => {
  const latest: Ticket = { ...ticket, completedAt: 20 };
  const board = {
    tickets: [{ ...ticket, id: 2, completedAt: 10 }, latest],
    runs: [],
    workflows: [],
    statuses: [],
  };
  const filter = { search: "", agentId: "", done: false };
  expect(ticketGroups(board, filter).result).toBe(latest);
  for (const change of [
    { search: "xyz" },
    { agentId: "dev" },
    { done: true },
  ]) {
    expect(
      ticketGroups(board, { ...filter, ...change }).result,
    ).toBeUndefined();
  }
  board.tickets.push({ ...ticket, id: 3, status: "backlog" });
  expect(ticketGroups(board, filter).result).toBeUndefined();
});
