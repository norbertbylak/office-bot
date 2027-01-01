import { useCallback, useState } from "react";
import type { OfficeClient } from "@office-bot/client";
import type { TicketFilters } from "../../../src/shared/work/ticketSearch";
import { type Live, useLive } from "../data";

export interface Filter extends TicketFilters {
  done: boolean;
  decisions: boolean;
  search: string;
  offset: number;
}
const initial: Filter = {
  done: false,
  decisions: false,
  search: "",
  offset: 0,
};

export function useTicketBoard(client: OfficeClient, live: Live) {
  const [filter, setFilter] = useState(initial);
  const { offset, search, decisions, done, agentId, goalId } = filter;
  const load = useCallback(
    () =>
      client.tickets(offset, undefined, search, decisions, {
        done,
        agentId,
        goalId,
      }),
    [client, offset, search, decisions, done, agentId, goalId],
  );
  const { data: board, error, ready } = useLive(load, live, "board");

  function change(patch: Partial<Filter>) {
    setFilter((current) => ({ ...current, offset: 0, ...patch }));
  }

  return { board, error, ready, filter, change };
}
