import { officeOwnerId } from "../office/team";
import type { WithMentions } from "../office/mentions";
import type { RunStatus, WorkStep } from "../chat/conversation";
import type { ReviewSummary } from "../chat/review";
import type { ThreadAddress } from "../workspace/locations";
import type { Revision } from "./revision";

export const ticketLimits = {
  title: 160,
  goalName: 60,
  description: 8_000,
  proposals: 20,
  handoffs: 8,
  comment: 4000,
  question: 2_000,
  suggestions: 6,
  suggestion: 300,
  reply: 4_000,
  output: 50_000,
  statuses: 22,
  statusLabel: 32,
} as const;

export const defaultStages = {
  backlog: "Backlog",
  todo: "To do",
  waiting: "Waiting",
  running: "In progress",
  question: "Needs your answer",
  consulting: "Asking an agent",
  review: "In review",
  merge: "To merge",
  blocked: "Blocked",
  done: "Done",
} as const;

export type StageId = keyof typeof defaultStages;

export const stages = Object.keys(defaultStages) as StageId[];

export function isBuiltInStage(status: string): status is StageId {
  return Object.hasOwn(defaultStages, status);
}

export interface TicketStatus {
  id: string;
  label: string;
}

export interface TicketFile {
  id: number;
  name: string;
}

export interface TicketDraft extends WithMentions {
  project?: string | null;
  dependsOn?: number[];
  goalId?: number | null | undefined;
  title: string;
  description: string;
  agentId: string | null;
  status: string;
}

export interface Clarification {
  requestType?: "question" | "materials" | "decision" | undefined;
  humanOnly?: boolean;
  text: string;
  suggestions: string[];
}

export interface TicketReply extends WithMentions {
  files?: TicketFile[];
  choice: string | null;
  comment: string;
}

export interface TicketQuestion extends Clarification {
  answeredAt?: number;
  at?: number;
  isOutput?: true;
  consultation?: {
    agentId: string;
    thread?: string;
    escalation?: "uncertain" | "unavailable" | "takeover";
    reason?: string;
  };
  agentId: string;
  id: number;
  reply: TicketReply | null;
}

export type FailureReason =
  Exclude<RunStatus, "complete" | "running"> | "access" | "start" | "inputs";

export interface TicketRecovery {
  reason: FailureReason;
  lastStep?: Pick<WorkStep, "kind" | "detail">;
  review?: { turnId: string; summary: ReviewSummary };
}

export interface TicketEntry extends WithMentions {
  kind:
    | "comment"
    | "queued"
    | "reply"
    | "handoff"
    | "result"
    | "pause"
    | "assignment"
    | "denied";
  at: number;
  authorId: string | null;
  text: string;
  toId?: string | null;
}

export type TicketReport =
  | { state: "queued" | "running" }
  | { state: "failed"; reason?: FailureReason }
  | { state: "sent"; text: string };

export interface Ticket extends TicketDraft, Revision {
  files?: TicketFile[];
  // Set until the requesting conversation has received the latest reply files.
  materialsForThread?: string | null;
  completedAt?: number;
  resultTurn?: string | null;
  blockReason?: FailureReason | null;
  // Projected from the last worker turn on the board, never part of a draft.
  recovery?: TicketRecovery;
  report?: TicketReport | null;
  followUpOf?: number;
  creatorId?: string | null;
  activity?: TicketEntry[];
  messageAt?: number | null;
  worktreeProject?: string | null;
  questions?: TicketQuestion[];
  approval?: { runId: number | null; cancelled?: true };
  project: string | null;
  source: string | null;
  chat: ThreadAddress | null;
  note: string;
  syncError: boolean;
}

// Personal tasks are on the office board. Folder-bound tickets are shown to
// agents only in that project, including when referenced by TASK number.
export function visibleInProject(ticket: Ticket, project: string) {
  return (
    !ticket.project ||
    ticket.project === project ||
    ticket.project.startsWith("private:")
  );
}

export function pendingQuestion(ticket: Ticket) {
  const question = ticket.questions?.at(-1);
  return ticket.status === "question" && question?.reply === null
    ? question
    : undefined;
}

export function hasAgent(agentId: string | null): agentId is string {
  return !!agentId && agentId !== officeOwnerId;
}

export function assignedToMe(ticket: Ticket) {
  return ticket.agentId === officeOwnerId || Boolean(pendingQuestion(ticket));
}

export function rejected(ticket: Ticket) {
  const last = ticket.questions?.at(-1);
  return Boolean(
    (last?.requestType === "decision" || last?.isOutput) &&
    last.reply?.choice === "reject",
  );
}

export function queueOrder(a: Ticket, b: Ticket) {
  return a.id - b.id;
}

export function isAutomaticStatus(status: string) {
  return (
    status === "waiting" ||
    status === "running" ||
    status === "consulting" ||
    status === "question"
  );
}

export function ticketLocked(ticket: Ticket) {
  // Waiting is the displayed state of a queued ticket with prerequisites.
  return Boolean(
    rejected(ticket) ||
    ticket.approval ||
    (ticket.status !== "waiting" && isAutomaticStatus(ticket.status)) ||
    ticket.report?.state === "running" ||
    ticket.report?.state === "queued",
  );
}
