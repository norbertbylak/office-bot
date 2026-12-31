import { revisionOf } from "#shared/work/revision";
import type { Ticket, TicketDraft } from "#shared/work/tickets";

export function editableFields({
  title,
  description,
  mentions,
  status,
  agentId,
  dependsOn,
  goalId,
}: TicketDraft): TicketDraft {
  return {
    title,
    description,
    ...(mentions?.length && { mentions }),
    status: status === "waiting" ? "todo" : status,
    dependsOn: dependsOn ?? [],
    agentId,
    goalId: goalId ?? null,
  };
}

export function stageChange(ticket: Ticket, status: string) {
  return {
    type: "ticket" as const,
    current: revisionOf(ticket),
    draft: { ...editableFields(ticket), status },
  };
}
