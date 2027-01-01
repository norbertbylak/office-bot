import type { WorkBoard } from "#shared/work/board";
import { indexChatTickets } from "#shared/chat/ticketLinks";

export function indexChatWork(board: WorkBoard | undefined) {
  const tickets = board?.tickets ?? [];
  const flows = new Map(board?.workflows.map((flow) => [flow.source, flow]));
  return {
    ...indexChatTickets(tickets),
    status: (id: string) =>
      board?.statuses.find((row) => row.id === id)?.label ?? id,
    workflow: (turn: string, id?: number) =>
      flows.get(turn) ?? board?.workflows.find((f) => f.id === id),
  };
}

export type ChatWorkIndex = ReturnType<typeof indexChatWork>;
