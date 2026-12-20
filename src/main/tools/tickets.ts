import {
  visibleInProject,
  ticketLocked,
  type Ticket,
} from "#shared/work/tickets";
import { attachDeliverables } from "./deliverables";
import { selectTickets, TicketConflict } from "../work/tickets/ticket-changes";
import { page, type Operation, type Session } from "./session";

function summary(ticket: Ticket) {
  const { id, title, agentId, status, dependsOn } = ticket;
  return {
    key: "TASK-" + id,
    title,
    agentId,
    status,
    dependsOn,
    locked: ticketLocked(ticket),
  };
}

type TicketOperation = Operation<
  | "search_tickets"
  | "read_tickets"
  | "attach_files"
  | "comment_ticket"
  | "plan_ticket"
  | "control_ticket"
  | "set_statuses"
>;

export async function ticketTool(tool: TicketOperation, session: Session) {
  const { store, selection, request, change, confirm } = session;
  const { work } = store;
  if (tool.name === "search_tickets") {
    const query = tool.query.trim().toLowerCase();
    const goals = new Map(
      work.tickets.goals().map(({ id, name }) => [id, name]),
    );
    const found = work.tickets.list().filter((ticket) => {
      if (!visibleInProject(ticket, request.project)) return false;
      const fields = [
        "TASK-" + ticket.id,
        ticket.title,
        ticket.description,
        ticket.status,
        (ticket.goalId && goals.get(ticket.goalId)) || "",
      ];
      return fields.some((field) => field.toLowerCase().includes(query));
    });
    const result = page(found, tool.offset);
    const items = result.items.map((ticket) => {
      const key = "TASK-" + ticket.id;
      if (!selection.has(key)) selection.set(key, ticket);
      const selected = selection.get(key)!;
      return {
        ...summary(selected),
        goal: selected.goalId ? goals.get(selected.goalId) : undefined,
      };
    });
    return { ...result, items };
  }
  if (tool.name === "read_tickets")
    return selectTickets(selection, tool.keys).map((ticket) => ({
      ...summary(ticket),
      goal: ticket.goalId ? work.tickets.goalName(ticket.goalId) : undefined,
      description: ticket.description,
      activity: ticket.activity?.slice(-10),
      files: ticket.files,
      questions: ticket.questions?.slice(-3),
      report: ticket.report,
      blockReason: ticket.blockReason,
      note: ticket.note,
    }));
  if (tool.name === "set_statuses") {
    await confirm(
      "replaceStatuses",
      tool.statuses.map((row) => row.id + " → " + row.label).join("\n"),
    );
    change({
      type: "statuses",
      previous: session.statuses,
      statuses: tool.statuses,
    });
    session.statuses = work.statuses();
    return { statuses: session.statuses };
  }
  const current = selectTickets(selection, [tool.key])[0]!;
  if (tool.name === "attach_files") {
    await attachDeliverables(session, current, tool.paths);
  } else if (tool.name === "comment_ticket") {
    // The running worker posts its own result atomically on completion.
    if (
      current.status === "running" &&
      current.chat?.thread === request.thread
    ) {
      return {
        saved: false,
        reason:
          "Include the note in your final reply. Office Bot posts it to this ticket automatically.",
      };
    }
    change({
      type: "comment",
      current,
      position: current.activity?.length ?? 0,
      text: tool.text,
    });
  } else if (tool.name === "control_ticket") {
    change(
      tool.action === "queue"
        ? { type: "queue", tickets: [current] }
        : { type: tool.action, current },
    );
  } else {
    if (ticketLocked(current)) throw new TicketConflict();
    const dependsOn = tool.after.length
      ? selectTickets(selection, tool.after).map((t) => t.id)
      : [];
    change({
      type: "ticket",
      current,
      draft: {
        ...current,
        dependsOn,
        status: current.status === "waiting" ? "todo" : current.status,
      },
    });
  }
  const saved = work.tickets.get(current.id);
  if (visibleInProject(saved, request.project)) selection.set(tool.key, saved);
  else selection.delete(tool.key);
  session.activity({
    kind: "ticketsUpdated",
    detail: tool.key,
    updatedTicketIds: [saved.id],
  });
  return {
    saved: summary(saved),
    ...(tool.name === "attach_files" && { files: saved.files }),
  };
}
