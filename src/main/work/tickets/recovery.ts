import type { DatabaseSync } from "node:sqlite";
import { turnKind } from "../../db/conversation-repository";
import type { RunStatus, WorkStep } from "#shared/chat/conversation";
import type { ReviewSummary } from "#shared/chat/review";
import type { Ticket, TicketRecovery } from "#shared/work/tickets";

// The chat can also contain manual messages. Only the last worker turn on
// THIS ticket describes its interrupted attempt. Never persist a second log.
export function recoveryFor(
  db: DatabaseSync,
  ticket: Ticket,
): TicketRecovery | undefined {
  const { chat, blockReason } = ticket;
  const beforeStart = blockReason ? { reason: blockReason } : undefined;
  if (!chat || chat.agentId !== ticket.agentId) return beforeStart;
  const row = db
    .prepare(
      `
    SELECT t.id, t.status, w.steps, r.summary
    FROM turns t JOIN turn_context c ON c.turn=t.id
    LEFT JOIN turn_work w ON w.turn=t.id
    LEFT JOIN turn_reviews r ON r.turn=t.id
    WHERE t.thread=? AND c.automatic=? AND json_extract(c.tickets,'$[0]')=?
    ORDER BY t.rowid DESC LIMIT 1
  `,
    )
    .get(chat.thread, turnKind.job, ticket.id);
  if (!row) return beforeStart;

  const status = row.status as RunStatus;
  if (status === "complete") return beforeStart;
  if (status === "running") return { reason: "stopped" };
  const steps = JSON.parse(String(row.steps ?? "[]")) as WorkStep[];
  const last = steps.findLast(
    (step) =>
      step.detail.trim() &&
      ![
        "session",
        "resume",
        "retry",
        "recover",
        "rateLimitRetry",
        "retryResumed",
        "summary",
      ].includes(step.kind),
  );
  return {
    reason: blockReason ?? status,
    ...(last && {
      lastStep: { kind: last.kind, detail: last.detail.slice(0, 320) },
    }),
    ...(row.summary && {
      review: {
        turnId: String(row.id),
        summary: JSON.parse(String(row.summary)) as ReviewSummary,
      },
    }),
  };
}
