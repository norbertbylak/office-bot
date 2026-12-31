import { officeOwnerId } from "#shared/office/team";
import type { WorkBoard } from "#shared/work/board";
import { assignedToMe, queueOrder, type Ticket } from "#shared/work/tickets";
import { ticketSearch } from "../../shared/work/ticketSearch";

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
  filter: TicketFilter,
) {
  const matches = ticketSearch(filter.search);
  const tickets =
    filter.goalId == null
      ? board.tickets
      : board.tickets.filter((ticket) => ticket.goalId === filter.goalId);
  const completed = tickets.filter((ticket) => ticket.status === "done").length;
  const visible = tickets.filter((ticket) => {
    if (filter.done !== (ticket.status === "done")) return false;
    const owner = assignedToMe(ticket)
      ? officeOwnerId
      : (ticket.agentId ?? "-");
    return (!filter.agentId || filter.agentId === owner) && matches(ticket);
  });
  const byStatus = Map.groupBy(visible, (ticket) => ticket.status);

  const order = new Set([...stageOrder, ...board.statuses.map(({ id }) => id)]);
  const labels = new Map(board.statuses.map(({ id, label }) => [id, label]));
  const groups = [...order].flatMap((id) => {
    const items = byStatus.get(id) ?? [];
    const compare = id === "done" ? latestCompletedFirst : queueOrder;
    return items.length || (!filter.done && movableStage(id))
      ? [{ id, label: labels.get(id) ?? id, items: items.sort(compare) }]
      : [];
  });
  const open = tickets.length - completed;
  const result =
    !filter.done && !filter.agentId && !filter.search.trim() && !open
      ? tickets
          .filter((ticket) => !ticket.approval?.cancelled)
          .toSorted(latestCompletedFirst)[0]
      : undefined;
  return { groups, completed, open, result };
}
