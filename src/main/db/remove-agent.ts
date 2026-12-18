import type { DatabaseSync } from "node:sqlite";
import { withoutAgent, type Office } from "#shared/office/team";
import type { WorkService } from "../work/work-service";
import { resolveConsultation } from "#shared/work/decision";
import { transaction } from "./database";

const threads = "SELECT id FROM threads WHERE agent=?";
const turns = `SELECT id FROM turns WHERE thread IN (${threads})`;

function attachmentIds(db: DatabaseSync, id: string) {
  return db
    .prepare(`SELECT id FROM chat_files WHERE thread IN (${threads})`)
    .all(id)
    .map((row) => String(row.id));
}

function forgetConversations(db: DatabaseSync, id: string) {
  // Delete dependents first. Review payloads cascade and fact_search has a delete trigger.
  db.prepare(`DELETE FROM provider_sessions WHERE thread IN (${threads})`).run(
    id,
  );
  for (const table of ["turn_files", "turn_context", "turn_work"]) {
    db.prepare(`DELETE FROM ${table} WHERE turn IN (${turns})`).run(id);
  }
  db.prepare(`DELETE FROM facts WHERE source_id IN (${turns})`).run(id);
  db.prepare(`DELETE FROM chat_files WHERE thread IN (${threads})`).run(id);
  db.prepare(`DELETE FROM turns WHERE thread IN (${threads})`).run(id);
  db.prepare("DELETE FROM threads WHERE agent=?").run(id);
  db.prepare("DELETE FROM project_grants WHERE agent=?").run(id);
  db.prepare("DELETE FROM execution_settings WHERE owner=?").run(id);
  db.prepare("DELETE FROM agent_locations WHERE agent=?").run(id);
}

function releaseTickets(work: WorkService, id: string) {
  for (const ticket of work.tickets.list()) {
    const question = ticket.questions?.at(-1);
    const pending =
      (ticket.status === "question" || ticket.status === "consulting") &&
      question?.agentId === id;
    const assigned = ticket.agentId === id;
    const creator = ticket.creatorId === id;
    const advisor =
      ticket.status === "consulting" && question?.consultation?.agentId === id;
    const linked = ticket.chat?.agentId === id;
    if (!pending && !assigned && !creator && !advisor && !linked) continue;
    const next = { ...ticket };
    if (creator) {
      next.creatorId = null;
      next.report = null;
    }
    if (linked) {
      next.chat = null;
      delete next.materialsForThread;
    }
    if (assigned && next.report?.state !== "sent") next.report = null;
    if (advisor) {
      Object.assign(next, resolveConsultation(ticket, "unavailable"));
    } else if (pending || assigned) {
      next.agentId = null;
      // A shared project remains the access boundary for results and dependent tickets.
      if (
        next.project?.startsWith("private:") ||
        next.project?.startsWith("computer:")
      )
        next.project = null;
      if (pending) {
        next.status = "blocked";
        next.note = question.text;
      }
      if (ticket.approval && ticket.status !== "done") delete next.approval;
    }
    work.tickets.save({ ...next, version: ticket.version + 1 });
  }
}

export function prepareAgentRemoval(
  db: DatabaseSync,
  work: WorkService,
  office: Office,
  id: string,
) {
  const next = withoutAgent(office, id);
  const flows = work.flows
    .list()
    .filter((flow) => flow.steps.some((step) => step.agentId === id));
  if (flows.some((flow) => work.runs.busy(flow.id))) return "activeFlow";
  if (
    work.tickets
      .inStages("running", "consulting")
      .some((ticket) =>
        ticket.status === "running"
          ? ticket.creatorId === id
          : (ticket.agentId === id || ticket.creatorId === id) &&
            !!ticket.questions?.at(-1)?.consultation?.thread,
      )
  )
    return "busy";
  return {
    attachments: attachmentIds(db, id),
    commit: () =>
      transaction(db, () => {
        for (const flow of flows) {
          const steps = flow.steps.map((step) =>
            step.agentId === id ? { ...step, agentId: "", project: "" } : step,
          );
          work.flows.save({
            ...flow,
            steps,
            next: null,
            version: flow.version + 1,
          });
        }
        releaseTickets(work, id);
        forgetConversations(db, id);
        db.prepare("UPDATE settings SET value=? WHERE key='office'").run(
          JSON.stringify(next),
        );
      }),
  };
}
