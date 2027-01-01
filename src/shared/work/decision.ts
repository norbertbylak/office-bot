import { officeOwnerId } from "../office/team";
import { endOf, type Mention } from "../office/mentions";
import {
  ticketLimits,
  ticketLocked,
  rejected,
  pendingQuestion,
  type Ticket,
  type TicketEntry,
  type TicketQuestion,
  type TicketReply,
} from "./tickets";

export function canMessageAgent(ticket: Ticket) {
  if (ticket.status === "running") return !ticket.approval;
  return (
    !ticketLocked(ticket) &&
    ticket.report?.state !== "failed" &&
    (ticket.status === "backlog" ||
      ticket.status === "review" ||
      ticket.status === "done" ||
      (ticket.status === "todo" && ticket.agentId === officeOwnerId))
  );
}

// Keep the text in the timeline once. The pointer survives retries and is
// cleared when the recipient answers, even if they return the work to backlog.
export function deliverMessage(
  ticket: Ticket,
  entry: TicketEntry,
  project: string,
) {
  if (!entry.toId || entry.authorId !== null)
    throw new Error("Missing recipient");
  return {
    status: "todo",
    agentId: entry.toId,
    project,
    report: null,
    messageAt: entry.at,
    chat: ticket.chat?.agentId === entry.toId ? ticket.chat : null,
    activity:
      ticket.activity?.map((item) =>
        item.at === entry.at ? { ...item, kind: "assignment" as const } : item,
      ) ?? [],
  };
}

// Only a selected, leading mention addresses the agent. Pasted names and
// references in the body remain ordinary comments.
export function messageRecipient(text: string, mentions?: Mention[]) {
  const first = mentions?.[0];
  if (
    first &&
    first.agentId !== officeOwnerId &&
    !text.slice(0, first.start).trim() &&
    text.slice(endOf(first)).trim()
  )
    return first;
  return undefined;
}

export function ownerReply(ticket: Ticket) {
  if (ticket.status !== "todo" || ticket.agentId !== officeOwnerId) return;
  const entry = ticket.activity?.findLast(({ kind }) => kind !== "comment");
  return entry?.kind === "handoff" && entry.toId === officeOwnerId
    ? entry
    : undefined;
}

export function outputVersion(ticket: Ticket) {
  return ticket.questions?.filter((question) => question.isOutput).length ?? 0;
}

export function outputQuestion(
  id: number,
  agentId: string,
  text: string,
): TicketQuestion {
  if (!text.trim() || text.length > ticketLimits.output)
    throw new Error("Invalid output");
  return {
    id,
    agentId,
    text,
    suggestions: ["approve", "changes", "reject"],
    isOutput: true,
    reply: null,
  };
}

export function canAnswer(
  question: Pick<TicketQuestion, "requestType" | "suggestions" | "isOutput">,
  reply: Pick<TicketReply, "choice" | "comment"> & {
    files?: readonly { name: string }[];
  },
) {
  const { choice, comment } = reply;
  if (reply.files?.length && question.requestType !== "materials") return false;
  if (question.requestType === "decision")
    return choice === "approve" || choice === "reject";
  if (question.isOutput && choice === "reject") return true;
  if (choice !== null && !question.suggestions.includes(choice)) return false;
  if (question.isOutput)
    return (
      choice === "approve" || (choice === "changes" && Boolean(comment.trim()))
    );
  return Boolean(choice || comment.trim() || reply.files?.length);
}

export function answerQuestion(
  ticket: Ticket,
  reply: TicketReply,
): Pick<Ticket, "status" | "agentId" | "questions"> {
  const question = pendingQuestion(ticket);
  if (!question || ticket.agentId !== null || !canAnswer(question, reply))
    throw new Error("Invalid ticket answer");

  const denied =
    (question.isOutput || question.requestType === "decision") &&
    reply.choice === "reject";
  return {
    status: denied
      ? "blocked"
      : question.isOutput && reply.choice === "approve"
        ? "done"
        : "todo",
    agentId: denied ? null : question.agentId,
    questions: [
      ...ticket.questions!.slice(0, -1),
      { ...question, reply, answeredAt: Date.now() },
    ],
  };
}

export function canResume(ticket: Ticket) {
  return (
    ticket.status === "blocked" &&
    !ticket.approval &&
    !rejected(ticket) &&
    !!ticket.agentId &&
    ticket.agentId !== officeOwnerId
  );
}

export function resumeTicket(ticket: Ticket): Partial<Ticket> {
  if (!canResume(ticket)) throw new Error("Cannot resume ticket");
  return { status: "todo" };
}

export function appendActivity(ticket: Ticket, entry: Omit<TicketEntry, "at">) {
  const history = ticket.activity ?? [];
  const at = Math.max(Date.now(), (history.at(-1)?.at ?? 0) + 1);
  return [...history, { ...entry, at }];
}

// Only a deliberate user action resets a chain of automatic handoffs.
export function handoffTicket(
  ticket: Ticket,
  toId: string,
  project: string | null,
  note: string,
): Partial<Ticket> {
  const authorId = ticket.agentId;
  if (
    ticket.status !== "running" ||
    !authorId ||
    !note.trim() ||
    authorId === toId
  )
    throw new Error("Invalid handoff");
  const history = ticket.activity ?? [];
  const boundary = history.findLastIndex(
    (entry) => entry.kind === "pause" || entry.kind === "assignment",
  );
  const hops = history
    .slice(boundary + 1)
    .filter((entry) => entry.kind === "handoff").length;
  const entry = { authorId, toId, text: note };
  const manual = toId === officeOwnerId;
  if (!manual && (!project || hops >= ticketLimits.handoffs))
    return {
      status: "blocked",
      activity: appendActivity(ticket, {
        ...entry,
        kind: project ? "pause" : "denied",
      }),
    };
  return {
    status: "todo",
    agentId: toId,
    project: manual && project?.startsWith("private:") ? null : project,
    chat: manual ? ticket.chat : null,
    note: manual ? note.slice(0, 2000) : "",
    activity: appendActivity(ticket, { ...entry, kind: "handoff" }),
  };
}

type QuestionState = Pick<Ticket, "questions" | "status" | "agentId">;

export function askQuestion(
  ticket: Ticket,
  question: TicketQuestion,
  advisor = ticket.creatorId,
): QuestionState {
  const prior = ticket.questions ?? [];
  // A repeated blocker, or a long back-and-forth, needs a human.
  const consult =
    advisor &&
    advisor !== question.agentId &&
    !ticket.approval &&
    advisor !== officeOwnerId &&
    !question.humanOnly &&
    question.requestType !== "decision" &&
    question.requestType !== "materials" &&
    prior.filter((entry) => entry.consultation).length < 3 &&
    !prior.some(
      (entry) => entry.text.toLowerCase() === question.text.toLowerCase(),
    );

  return {
    status: consult ? "consulting" : "question",
    agentId: consult ? question.agentId : null,
    questions: [
      ...prior,
      consult ? { ...question, consultation: { agentId: advisor } } : question,
    ],
  };
}

export function assignConsultation(ticket: Ticket, thread: string) {
  const question = ticket.questions?.at(-1);
  const target = question?.consultation;
  if (
    ticket.status !== "consulting" ||
    !target ||
    target.thread ||
    question.agentId !== ticket.agentId
  )
    throw new Error("Consultation already taken");
  return [
    ...ticket.questions!.slice(0, -1),
    { ...question, consultation: { ...target, thread } },
  ];
}

export function resolveConsultation(
  ticket: Ticket,
  outcome: "answer" | "uncertain" | "unavailable" | "takeover",
  text = "",
): QuestionState {
  const question = ticket.questions?.at(-1);
  const target = question?.consultation;
  if (
    ticket.status !== "consulting" ||
    !target ||
    question.agentId !== ticket.agentId ||
    question.reply ||
    question.requestType === "decision" ||
    question.isOutput ||
    ticket.approval
  )
    throw new Error("No active consultation");
  const previous = ticket.questions!.slice(0, -1);
  if (
    outcome === "answer" &&
    text.trim() &&
    text.length <= ticketLimits.reply
  ) {
    return {
      status: "todo",
      agentId: question.agentId,
      questions: [
        ...previous,
        { ...question, reply: { choice: null, comment: text.trim() } },
      ],
    };
  }
  return {
    status: "question",
    agentId: null,
    questions: [
      ...previous,
      {
        ...question,
        consultation: {
          ...target,
          escalation: outcome === "answer" ? "unavailable" : outcome,
          ...(outcome === "uncertain" && {
            reason: text.trim().slice(0, 2000),
          }),
        },
      },
    ],
  };
}
