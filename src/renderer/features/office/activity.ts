import type { OfficeActivity } from "#shared/office/activity";
import { pendingQuestion, type Ticket } from "#shared/work/tickets";
import type { Run } from "#shared/work/workflows";
import type { ThreadAddress } from "#shared/workspace/locations";
import type { OfficeSignals, WorkMotion } from "./petInteraction";

export type Indicator =
  | "working"
  | "reading"
  | "writing"
  | "retrying"
  | "asking"
  | "answer"
  | "review"
  | "failed"
  | "finished";
type TicketTarget = { ticket: Ticket; conversation?: never };
type ChatTarget = { conversation: ThreadAddress; ticket?: never };

export type Badge = (TicketTarget | ChatTarget) & {
  agentId: string;
  state: Indicator;
  partner?: string;
  startedAt?: number;
};

export interface FloorActivity {
  badges: Map<string, Badge>;
  signals: OfficeSignals;
  requests: (Badge & TicketTarget)[];
}

function motion(turn: OfficeActivity): WorkMotion {
  if (turn.action === "edit") return "writing";
  if (turn.action === "read" || turn.action === "search") return "reading";
  if (turn.action === "retry" || turn.action === "rateLimitRetry")
    return "retrying";
  return "working";
}

export function floorActivity(
  turns: readonly OfficeActivity[],
  tickets: readonly Ticket[],
  runs: readonly Run[] = [],
): FloorActivity {
  const badges = new Map<string, Badge>();
  const signals: OfficeSignals = {
    work: new Map(),
    visits: new Map(),
    celebrate: new Map(),
  };
  const requests: FloorActivity["requests"] = [];
  const byId = new Map(tickets.map((ticket) => [ticket.id, ticket]));
  for (const run of runs) {
    const from = run.chats.at(-2);
    const to = run.chats.at(-1);
    if (run.status === "working" && from && to && from.agentId !== to.agentId) {
      signals.visits.set(from.agentId, { host: to.agentId, key: to.thread });
    }
  }
  // The newest live turn takes precedence over any just-finished one.
  for (const turn of turns) {
    const { agentId, startedAt } = turn;
    const ticket = turn.ticketId ? byId.get(turn.ticketId) : undefined;
    const live = turn.status === "running";
    if (signals.work.has(agentId) || (!live && badges.has(agentId))) continue;
    const target = ticket
      ? { ticket }
      : {
          conversation: { agentId, thread: turn.thread, project: turn.project },
        };
    if (live) {
      if (turn.partnerId) {
        signals.visits.set(agentId, { host: turn.partnerId, key: turn.id });
        signals.work.set(agentId, "working");
        badges.set(agentId, {
          agentId,
          state: "asking",
          partner: turn.partnerId,
          ...target,
          startedAt,
        });
        continue;
      }
      const state = motion(turn);
      signals.work.set(agentId, state);
      signals.celebrate.delete(agentId);
      badges.set(agentId, { agentId, state, ...target, startedAt });
    } else {
      const finished =
        turn.status === "complete" && ticket?.status !== "blocked";
      if (
        finished &&
        ticket?.status !== "todo" &&
        ticket?.status !== "waiting" &&
        ticket?.status !== "question" &&
        ticket?.status !== "consulting"
      )
        signals.celebrate.set(agentId, turn.id);
      badges.set(agentId, {
        agentId,
        state: finished ? "finished" : "failed",
        ...target,
      });
      continue;
    }
    if (
      ticket?.report?.state === "running" &&
      ticket.creatorId === agentId &&
      ticket.agentId
    ) {
      signals.visits.set(ticket.agentId, { host: agentId, key: turn.id });
      continue;
    }
    const handoff = ticket?.activity?.findLast(
      (entry) => entry.kind === "handoff" || entry.kind === "assignment",
    );
    const parent = ticket?.dependsOn?.at(-1);
    const sender = handoff?.authorId ?? (parent && byId.get(parent)?.agentId);
    if (sender && sender !== agentId) {
      signals.visits.set(sender, { host: agentId, key: turn.id });
      continue;
    }
    if (
      turn.delegatedBy &&
      turn.delegatedBy !== agentId &&
      !ticket?.questions?.length &&
      !signals.visits.has(turn.delegatedBy)
    ) {
      signals.visits.set(turn.delegatedBy, { host: agentId, key: turn.id });
    }
  }
  for (const ticket of tickets) {
    const question = ticket.questions?.at(-1);
    const id = ticket.agentId;
    if (
      id &&
      (ticket.status === "review" || ticket.status === "blocked") &&
      !signals.work.has(id)
    ) {
      if (!badges.has(id) || badges.get(id)?.ticket?.id === ticket.id)
        badges.set(id, {
          agentId: id,
          state: ticket.status === "review" ? "review" : "failed",
          ticket,
        });
    }
    if (ticket.status === "consulting" && question?.consultation) {
      const guest = question.agentId;
      const host = question.consultation.agentId;
      signals.visits.set(guest, { host, key: ticket.id + "-" + question.id });
      badges.set(guest, {
        agentId: guest,
        state: "asking",
        partner: host,
        ticket,
      });
    }
    const pending = pendingQuestion(ticket);
    if (pending)
      requests.push({ agentId: pending.agentId, state: "answer", ticket });
  }
  for (const request of requests) {
    if (badges.get(request.agentId)?.state !== "answer")
      badges.set(request.agentId, request);
  }
  return { badges, signals, requests };
}
