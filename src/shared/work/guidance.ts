import type { Ticket } from "./tickets";

interface Guidance {
  key: string;
  at: number;
  question?: string;
  text: string;
}

// Derive the latest owner context from its actual source. Never copy a
// permission, a materials request, a colleague's advice or an approval.
export function ownerGuidance(tickets: readonly Ticket[]): Guidance[] {
  const notes: Guidance[] = [];
  for (const ticket of tickets) {
    if (ticket.approval) continue;
    const key = "TASK-" + ticket.id;
    for (const entry of ticket.activity ?? []) {
      if (entry.kind === "comment" && entry.authorId === null)
        notes.push({ key, at: entry.at, text: entry.text });
    }
    for (const q of ticket.questions ?? []) {
      if (
        !q.reply ||
        q.isOutput ||
        q.reply.files?.length ||
        (q.requestType && q.requestType !== "question") ||
        (q.consultation && !q.consultation.escalation)
      )
        continue;
      const text = [q.reply.choice, q.reply.comment]
        .filter(Boolean)
        .join(" · ");
      if (text)
        notes.push({
          key,
          at: q.answeredAt ?? q.at ?? 0,
          question: q.text,
          text,
        });
    }
  }
  return notes.sort((a, b) => b.at - a.at);
}
