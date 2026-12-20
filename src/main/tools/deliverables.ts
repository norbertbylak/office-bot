import { basename } from "node:path";
import {
  ticketLocked,
  visibleInProject,
  type Ticket,
} from "#shared/work/tickets";
import { transaction } from "../db/database";
import { maxBatchBytes } from "../db/ticket-files";
import { TicketConflict } from "../work/tickets/ticket-changes";
import { readSharedBytes } from "../workspace/shared-files";
import type { Session } from "./session";

// Agents supply Shared keys, never arbitrary host paths. Keep a snapshot on
// the ticket so later edits or cleanup cannot change what was delivered.
export async function attachDeliverables(
  { dataDir, signal, store, request, job, changed }: Session,
  expected: Ticket,
  paths: string[],
) {
  if (!paths.length || paths.length > 20) throw new TicketConflict();
  const batch: { name: string; content: Buffer }[] = [];
  let remaining = maxBatchBytes;
  for (const path of new Set(paths)) {
    signal.throwIfAborted();
    const key = path.replace(/^Shared\//, "");
    const content = await readSharedBytes(dataDir, key, remaining);
    if (!content) throw new TicketConflict();
    remaining -= content.length;
    batch.push({ name: basename(key), content });
  }
  signal.throwIfAborted();
  const { db, work, access } = store;
  transaction(db, () => {
    const current = work.tickets.current(expected);
    const own = job?.kind === "ticket" && job.ticket.id === current.id;
    if (
      access.require(request) !== "write" ||
      (job && !work.canApply(job, request)) ||
      (!own &&
        (ticketLocked(current) ||
          !visibleInProject(current, request.project))) ||
      (current.project &&
        !current.project.startsWith("private:") &&
        access.require({
          agentId: request.agentId,
          project: current.project,
        }) !== "write")
    )
      throw new TicketConflict();
    const files = [...(current.files ?? [])];
    const existing = db.prepare(
      "SELECT id FROM ticket_files WHERE ticket=? AND name=? AND content=?",
    );
    const insert = db.prepare(
      "INSERT INTO ticket_files(ticket,name,content) VALUES (?,?,?)",
    );
    for (const { name, content } of batch) {
      const row = existing.get(current.id, name, content);
      if (row && files.some((file) => file.id === row.id)) continue;
      const id = Number(insert.run(current.id, name, content).lastInsertRowid);
      files.push({ id, name });
    }
    if (files.length === (current.files?.length ?? 0)) return;
    // The active worker must keep its claimed version until it posts the result.
    if (own) work.tickets.save({ ...current, files });
    else work.tickets.update(current, { files });
  });
  changed("board");
}
