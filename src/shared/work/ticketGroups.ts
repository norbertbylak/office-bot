import type { WorkBoard } from "./board";
import { pendingQuestion, queueOrder, type Ticket } from "./tickets";
import {
  matchesTicket,
  ticketSearch,
  type TicketFilters,
} from "./ticketSearch";

const stageOrder = [
  "question",
  "consulting",
  "running",
  "review",
  "merge",
  "blocked",
  "waiting",
  "todo",
  "backlog",
];

export interface TicketFilter {
  done: boolean;
  goalId?: number | null;
  agentId: string;
  search: string;
}

export function movableStage(id: string) {
  return id === "backlog" || id === "todo";
}

function latestCompletedFirst(a: Ticket, b: Ticket) {
  return (b.completedAt ?? -1) - (a.completedAt ?? -1);
}

export function ticketGroups(
  board: Pick<WorkBoard, "tickets" | "statuses">,
  filter: TicketFilters & { search?: string; decisions?: boolean },
) {
  const matches = ticketSearch(filter.search ?? "");
  const tickets =
    filter.goalId == null
      ? board.tickets
      : board.tickets.filter((ticket) => ticket.goalId === filter.goalId);
  const completed = tickets.filter((ticket) => ticket.status === "done").length;
  const visible = tickets.filter(
    (ticket) =>
      matchesTicket(ticket, filter) &&
      matches(ticket) &&
      (!filter.decisions || !!pendingQuestion(ticket)),
  );
  const groups = groupByStage(visible, board.statuses, !filter.done);
  for (const group of groups)
    group.items.sort(group.id === "done" ? latestCompletedFirst : queueOrder);
  const open = tickets.length - completed;
  const result =
    !filter.done && !filter.agentId && !filter.search?.trim() && !open
      ? tickets
          .filter((ticket) => !ticket.approval?.cancelled)
          .sort(latestCompletedFirst)[0]
      : undefined;
  return { groups, completed, open, result };
}

// Pages from the host are already sorted. Grouping must keep that order.
export function groupByStage<T extends { status: string }>(
  tickets: readonly T[],
  statuses: readonly { id: string; label: string }[],
  includeEmpty = false,
) {
  const groups = new Map<string, T[]>();
  for (const ticket of tickets) {
    const items = groups.get(ticket.status);
    if (items) items.push(ticket);
    else groups.set(ticket.status, [ticket]);
  }
  const labels = new Map(statuses.map(({ id, label }) => [id, label]));
  const order = new Set([...stageOrder, ...labels.keys(), ...groups.keys()]);
  return [...order].flatMap((id) => {
    const items = groups.get(id) ?? [];
    return items.length || (includeEmpty && movableStage(id))
      ? [{ id, label: labels.get(id) ?? id, items }]
      : [];
  });
}
