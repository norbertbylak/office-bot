import { assignedToMe, type Ticket } from "./tickets";
import { officeOwnerId } from "../office/team";

export interface TicketFilters {
  agentId?: string | undefined;
  goalId?: number | null | undefined;
  done?: boolean | undefined;
}

export function matchesTicket(ticket: Ticket, filter: TicketFilters) {
  const owner = assignedToMe(ticket) ? officeOwnerId : (ticket.agentId ?? "-");
  return (
    (filter.goalId == null || filter.goalId === ticket.goalId) &&
    (!filter.agentId || filter.agentId === owner) &&
    (filter.done === undefined || filter.done === (ticket.status === "done"))
  );
}

// Both the board and attachment picker search the same ticket fields.
export function ticketSearch(query: string) {
  const text = query.trim().toLowerCase();
  return ({ id, title, description }: Ticket) =>
    !text || `TASK-${id} ${title} ${description}`.toLowerCase().includes(text);
}
