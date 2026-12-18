import type { WorkBoard } from "#shared/work/board";
import { queueOrder } from "#shared/work/tickets";

export function indexChatWork(board: WorkBoard | undefined) {
  const tickets = board?.tickets ?? [];
  const byId = new Map(tickets.map((ticket) => [ticket.id, ticket]));
  const bySource = Map.groupBy(
    tickets.filter((ticket) => ticket.source),
    (ticket) => ticket.source,
  );
  for (const group of bySource.values()) group.sort(queueOrder);

  const flows = new Map(board?.workflows.map((flow) => [flow.source, flow]));
  return {
    ticket: (id: number) => byId.get(id),
    status: (id: string) =>
      board?.statuses.find((row) => row.id === id)?.label ?? id,
    created: (turn: string) => bySource.get(turn) ?? [],
    workflow: (turn: string, id?: number) =>
      flows.get(turn) ?? board?.workflows.find((f) => f.id === id),
    attached: (ids: number[]) => ids.flatMap((id) => byId.get(id) ?? []),
  };
}

export type ChatWorkIndex = ReturnType<typeof indexChatWork>;
