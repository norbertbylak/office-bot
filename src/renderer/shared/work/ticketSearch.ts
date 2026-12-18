import type { Ticket } from "#shared/work/tickets";

// Both the board and attachment picker search the same ticket fields.
export function ticketSearch(query: string) {
  const text = query.trim().toLowerCase();
  return ({ id, title, description }: Ticket) =>
    !text || `TASK-${id} ${title} ${description}`.toLowerCase().includes(text);
}
