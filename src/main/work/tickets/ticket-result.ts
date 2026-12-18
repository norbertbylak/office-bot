import type { WorkAnswer } from "#shared/work/board";
import {
  askQuestion,
  outputQuestion,
  resolveConsultation,
} from "#shared/work/decision";
import { ticketLimits, type Ticket } from "#shared/work/tickets";
import type { CompletionEdit } from "./ticket-changes";
import { reviewLink } from "./pull-requests";
import { clarification } from "../validation";

function consultationResult(
  ticket: Ticket,
  answer: WorkAnswer | null,
  reply: string,
) {
  if (
    answer?.consultation === "answer" &&
    !answer.question &&
    answer.outcome !== "blocked"
  )
    return resolveConsultation(ticket, "answer", reply);
  if (answer?.consultation === "escalate")
    return resolveConsultation(ticket, "uncertain", reply);
  return resolveConsultation(ticket, "unavailable");
}

export function ticketResult(
  ticket: Ticket,
  answer: WorkAnswer | null,
  reply: string,
  completion?: CompletionEdit,
): Partial<Ticket> {
  if (ticket.status === "consulting")
    return consultationResult(ticket, answer, reply);
  if (!ticket.agentId) throw new Error("Missing ticket owner");
  if (answer?.question) {
    const question = clarification.parse(answer.question);
    return {
      ...askQuestion(
        ticket,
        {
          ...question,
          ...(question.requestType === "decision" && {
            humanOnly: true,
            suggestions: ["approve", "reject"],
          }),
          ...(question.requestType === "materials" && { humanOnly: true }),
          at: Date.now(),
          id: ticket.version,
          agentId: ticket.agentId,
          reply: null,
        },
        answer.askAgentId ?? undefined,
      ),
      syncError: false,
    };
  }
  if (ticket.approval) {
    if (!answer || answer.outcome === "blocked")
      return { status: "blocked", note: reply.slice(0, 2000) };
    const question = outputQuestion(ticket.version, ticket.agentId, reply);
    return {
      status: "question",
      agentId: null,
      questions: [...(ticket.questions ?? []), question],
    };
  }
  const status =
    completion?.status ??
    (answer?.outcome === "review" || answer?.outcome === "done"
      ? answer.outcome
      : "blocked");
  let description = completion?.description ?? ticket.description;
  const link = status === "review" && reviewLink(reply);
  if (link && reviewLink(description) !== link) {
    const updated = [description, link].filter(Boolean).join("\n\n");
    if (updated.length <= ticketLimits.description) description = updated;
  }

  return {
    ...completion,
    status,
    description,
    note: reply.slice(0, 2000),
    syncError: false,
  };
}
