import type { DatabaseSync } from "node:sqlite";
import type { RunStatus, WorkKind } from "#shared/chat/conversation";
import { type OfficeActivity, activityLingerMs } from "#shared/office/activity";
import { turnKind } from "./conversation-repository";

// Only expose the last action category, never prompts, filenames or CLI output.
export function officeActivity(db: DatabaseSync): OfficeActivity[] {
  return db
    .prepare(
      `SELECT t.id,t.status,t.thread,h.agent,c.project,w.started_at,w.finished_at,
      author.agent AS delegatedBy,
      json_extract(w.steps,'$[#-1].partnerId') AS partnerId,
      json_extract(w.steps,'$[#-1].kind') AS action,
      CASE WHEN c.automatic!=? THEN json_extract(c.tickets,'$[0]') END AS ticket
    FROM turn_work w JOIN turns t ON t.id=w.turn JOIN threads h ON h.id=t.thread
    JOIN turn_context c ON c.turn=t.id
    LEFT JOIN tickets ticket ON c.automatic=? AND ticket.id=json_extract(c.tickets,'$[0]')
    LEFT JOIN turns source ON source.id=json_extract(ticket.data,'$.source')
    LEFT JOIN threads author ON author.id=source.thread
    WHERE (w.finished_at IS NULL OR w.finished_at>?) AND t.status NOT IN ('interrupted','stopped')
    ORDER BY w.started_at DESC`,
    )
    .all(turnKind.manual, turnKind.job, Date.now() - activityLingerMs)
    .map((row) => ({
      id: String(row.id),
      thread: String(row.thread),
      agentId: String(row.agent),
      partnerId: row.partnerId as string | null,
      delegatedBy: row.delegatedBy as string | null,
      project: String(row.project),
      startedAt: Number(row.started_at),
      finishedAt: row.finished_at as number | null,
      status: row.status as RunStatus,
      action: row.action as WorkKind | null,
      ticketId: row.ticket as number | null,
    }));
}
