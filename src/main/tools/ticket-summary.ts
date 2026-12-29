import { waitingForInputs } from "#shared/work/dependencies";
import { ticketLocked, type Ticket } from "#shared/work/tickets";
import type { TicketRecords } from "../work/records";

// Keep the selected revision intact for edits. Only the displayed status
// changes when an unfinished prerequisite holds a queued ticket.
export function ticketSummary(records: TicketRecords, page: Ticket[] = []) {
  const known = new Map(page.map((ticket) => [ticket.id, ticket]));
  const lookup = (id: number) => known.get(id) ?? records.find(id);
  let goals: Map<number, string> | undefined;
  return (ticket: Ticket) => {
    if (ticket.goalId && !goals)
      goals = new Map(records.goals().map(({ id, name }) => [id, name]));
    return {
      key: "TASK-" + ticket.id,
      title: ticket.title,
      status: waitingForInputs(ticket, lookup) ? "waiting" : ticket.status,
      agentId: ticket.agentId,
      dependsOn: ticket.dependsOn?.length ? ticket.dependsOn : undefined,
      goal: ticket.goalId ? goals?.get(ticket.goalId) : undefined,
      locked: ticketLocked(ticket),
    };
  };
}
