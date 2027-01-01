import { queueOrder, type Ticket } from "../work/tickets";
import type { Turn } from "./conversation";

export function updatedTicketIds(turn: Turn) {
  return [
    ...new Set(turn.steps.flatMap((step) => step.updatedTicketIds ?? [])),
  ];
}

export function indexChatTickets(tickets: readonly Ticket[]) {
  const byId = new Map(tickets.map((ticket) => [ticket.id, ticket]));
  const bySource = Map.groupBy(
    tickets.filter((ticket) => ticket.source),
    (ticket) => ticket.source,
  );
  for (const group of bySource.values()) group.sort(queueOrder);

  return {
    ticket: (id: number) => byId.get(id),
    created: (turn: string) => bySource.get(turn) ?? [],
    attached: (ids: number[]) => ids.flatMap((id) => byId.get(id) ?? []),
  };
}
