import type { TicketDraft } from "#shared/work/tickets";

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
