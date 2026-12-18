import { useEffect, useState } from "react";
import type { ChatView } from "#shared/chat/conversation";
import { hasResult } from "#shared/office/progress";
import type { Ticket } from "#shared/work/tickets";
import { useWorkspaceQuery } from "../../shared/workspace/useWorkspaceQuery";

// Board and transcript arrive independently. A click alone doesn't mean the
// result loaded, and the chat may already be open when the worker finishes.
function visibleResult(
  view: ChatView | undefined,
  tickets: Ticket[] | undefined,
) {
  if (!view) return;
  const ticket = tickets?.find(
    (item) => item.chat?.thread === view.thread && hasResult(item),
  );
  if (!ticket) return;
  const result = view.turns.findLast((turn) =>
    turn.ticketIds?.includes(ticket.id),
  );
  return result?.status === "complete" ? ticket.id : undefined;
}

function readProgress() {
  return window.officeBot.progress();
}

export function useProgress(
  view: ChatView | undefined,
  tickets: Ticket[] | undefined,
) {
  const { data: progress, failed } = useWorkspaceQuery(
    "progress",
    readProgress,
  );
  const [failedResult, setFailedResult] = useState<number>();
  const ticketId =
    progress && !progress.completed.includes("result")
      ? visibleResult(view, tickets)
      : undefined;

  useEffect(() => {
    if (ticketId === undefined) return;
    let active = true;
    void window.officeBot
      .changeProgress({ type: "viewResult", ticketId })
      .catch(() => {
        if (active) setFailedResult(ticketId);
      });
    return () => {
      active = false;
    };
  }, [ticketId]);

  return {
    progress,
    failed: failed || (ticketId !== undefined && ticketId === failedResult),
  };
}
