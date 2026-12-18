import type { Ticket, TicketEntry, TicketQuestion } from "#shared/work/tickets";

export function discussionEntries(ticket: Ticket) {
  const entries: (TicketEntry | TicketQuestion)[] = [
    ...(ticket.activity ?? []),
  ];
  // Early tickets only stored a completion note. Do not duplicate modern results.
  if (
    !ticket.approval &&
    ticket.status === "done" &&
    ticket.completedAt &&
    ticket.note &&
    !ticket.activity?.some(
      (entry) => entry.kind === "result" || entry.kind === "handoff",
    )
  ) {
    entries.push({
      kind: "result",
      at: ticket.completedAt,
      authorId: ticket.chat?.agentId ?? ticket.agentId,
      text: ticket.note,
    });
  }
  for (const question of ticket.questions ?? []) {
    if (question.reply) {
      entries.push(question);
    }
  }
  // Old questions have no timestamp. Keep them together, newest first.
  return entries.reverse().sort((a, b) => (b.at ?? 0) - (a.at ?? 0));
}
