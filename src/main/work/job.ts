import { officeOwnerId } from "#shared/office/team";
import type { ProjectAccessService } from "../workspace/project-access";
import { randomUUID } from "node:crypto";
import type { SendRequest } from "#shared/chat/conversation";
import type {
  Ticket,
  TicketEntry,
  TicketQuestion,
  TicketRecovery,
} from "#shared/work/tickets";
import type { Run, Workflow } from "#shared/work/workflows";
import { projectForPeer, type ChatAddress } from "#shared/workspace/locations";

export interface TicketJob extends ChatAddress {
  kind: "ticket" | "revision" | "consultation" | "report";
  workerThread?: string;
  message?: TicketEntry;
  inputs?: Ticket[];
  recovery?: TicketRecovery;
  ticket: Ticket;
}

export interface WorkflowJob extends ChatAddress {
  kind: "workflow" | "approval";
  flow: Workflow;
  run: Run;
  step: Workflow["steps"][number];
}

export type Job = TicketJob | WorkflowJob;

function assignmentMessage(ticket: Ticket) {
  if (ticket.messageAt === null) return;
  if (ticket.messageAt !== undefined) {
    return ticket.activity?.find(
      (entry) =>
        entry.at === ticket.messageAt &&
        entry.toId === ticket.agentId &&
        entry.kind === "assignment",
    );
  }
  // Older tickets tracked pending messages only through the timeline.
  // An explicit null above means the message has already been consumed.
  const entry = ticket.activity?.findLast(
    ({ kind }) => kind !== "comment" && kind !== "pause",
  );
  if (
    entry?.kind === "assignment" &&
    entry.authorId === null &&
    entry.toId === ticket.agentId &&
    entry.text &&
    entry.at > (ticket.questions?.at(-1)?.at ?? 0)
  )
    return entry;
  return undefined;
}

export function ticketJob(
  ticket: Ticket,
  access: ProjectAccessService,
): TicketJob {
  const consulting = ticket.status === "consulting";
  const agentId = consulting
    ? ticket.questions?.at(-1)?.consultation?.agentId
    : ticket.agentId;
  if (
    !agentId ||
    agentId === officeOwnerId ||
    (!consulting && ticket.status !== "todo")
  )
    throw new Error("Ticket is not queued");
  const message = consulting ? undefined : assignmentMessage(ticket);
  // A returning worker may resume in the actual work folder after selection.
  const project =
    consulting && ticket.chat
      ? projectForPeer(ticket.chat, agentId)
      : ticket.approval || message
        ? ticket.project
        : access.current(agentId);
  if (!project) throw new Error("Missing ticket folder");
  return {
    kind: consulting ? "consultation" : ticket.approval ? "revision" : "ticket",
    agentId,
    project,
    ticket,
    ...(message && { message }),
  };
}

export function reportJob(ticket: Ticket): TicketJob {
  if (!ticket.creatorId || !ticket.project || !ticket.agentId)
    throw new Error("Missing report target");
  return {
    kind: "report",
    ticket,
    agentId: ticket.creatorId,
    project: projectForPeer(
      { agentId: ticket.agentId, project: ticket.project },
      ticket.creatorId,
    ),
  };
}

export function workflowJob(run: Run, flow: Workflow): WorkflowJob {
  const step = flow.steps[run.index];
  if (!step || run.status !== "queued" || run.flowId !== flow.id)
    throw new Error("Invalid queued step");
  return {
    kind: step.approval ? "approval" : "workflow",
    agentId: step.agentId,
    project: step.project,
    flow,
    run,
    step,
  };
}

export function stepTitle({ flow, run }: WorkflowJob) {
  return `${flow.name} · ${run.index + 1}/${flow.steps.length}`;
}

export function previousOutput({ flow, run }: WorkflowJob) {
  const previous = flow.steps
    .slice(0, run.index)
    .reverse()
    .find((step) => step.kind !== "condition");
  if (!previous) return undefined;
  // Active workflows cannot be edited. A gated step advances only when
  // WorkService accepts the user's approval of this exact revision.
  return {
    ...(previous.kind === "script"
      ? { source: "script" }
      : { agentId: previous.agentId }),
    text: run.summary,
    approvedByUser: previous.approval,
  };
}

function answerMessage(question: TicketQuestion | undefined) {
  if (
    !question?.reply ||
    (question.consultation && !question.consultation.escalation)
  )
    return { text: "" };
  const { choice, comment, mentions } = question.reply;
  const text = [choice, comment].filter(Boolean).join("\n");
  const prefix = text.length - comment.length;
  return {
    text,
    ...(mentions?.length && {
      mentions: mentions.map((item) => ({
        ...item,
        start: item.start + prefix,
      })),
    }),
  };
}

// Worker conversations survive handoffs. Only a fresh answer becomes user text.
// Advice and delivery always run in isolated conversations.
export function jobRequest(job: Job): SendRequest {
  const { agentId, project } = job;
  const address = { agentId, project, id: randomUUID() };
  if ("run" in job) {
    return {
      ...address,
      thread: randomUUID(),
      text: [stepTitle(job), job.step.prompt].join("\n\n"),
    };
  }
  const { ticket } = job;
  const message = !job.recovery && job.message;
  const last = ticket.questions?.at(-1);
  const question = last?.agentId === agentId ? last : undefined;
  const answered =
    (job.kind === "ticket" || job.kind === "revision") &&
    !job.recovery &&
    ticket.chat?.agentId === agentId &&
    question?.reply &&
    ticket.note === "" &&
    !ticket.resultTurn;
  return {
    ...address,
    thread: job.workerThread ?? (answered ? ticket.chat!.thread : randomUUID()),
    ticketIds: [ticket.id],
    ...(message
      ? { text: message.text, mentions: message.mentions }
      : answered
        ? answerMessage(question)
        : { text: "" }),
  };
}
