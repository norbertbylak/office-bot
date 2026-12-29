import type { WithMentions } from "../office/mentions";
import type { SpecialistId } from "../office/specialists";
import type { DesktopAction } from "./desktop";
import type { ThreadAddress } from "../workspace/locations";
import type { Provider } from "./providers";
import type { ReviewSummary } from "./review";

export const chatLimits = {
  message: 20_000,
  agentsPerCall: 8,
  attachedTickets: 12,
  memory: 500,
  factsPerTurn: 4,
} as const;

export type RunStatus =
  | "running"
  | "complete"
  | "denied"
  | "stopped"
  | "interrupted"
  | "invalidResponse"
  | "connectionLost"
  | "networkError"
  | "resultRejected"
  | "timeout"
  | "missing"
  | "login"
  | "limit"
  | "throttled"
  | "operationCancelled"
  | "operationFailed"
  | "ticketConflict"
  | "ticketLinked"
  | "deleteCancelled"
  | "duplicateName"
  | "failed";

export type WorkKind =
  | "session"
  | "resume"
  | "recover"
  | "rateLimitRetry"
  | "retry"
  | "retryResumed"
  | "read"
  | "search"
  | "command"
  | "edit"
  | "contact"
  | "accessGranted"
  | "ticketsUpdated"
  | "ticketsDeleted"
  | "teamAdded"
  | "tool"
  | "toolError"
  | "saved"
  | "summary"
  | "comment";

export interface WorkStep {
  desktopAction?: DesktopAction;
  flowId?: number;
  granted?: "read" | "write";
  partnerId?: string;
  addedAgentIds?: string[];
  updatedTicketIds?: number[];
  kind: WorkKind;
  detail: string;
}

export interface ChatFile {
  id: string;
  name: string;
}

export interface Turn extends WithMentions {
  project: string;
  review?: ReviewSummary;
  ticketIds?: number[];
  ticketContinuation?: boolean;
  manual?: boolean;
  files: ChatFile[];
  id: string;
  text: string;
  reply: string;
  provider: Provider;
  status: RunStatus;
  startedAt: number | null;
  finishedAt: number | null;
  steps: (WorkStep & { id: string })[];
}

export interface Conversation extends ThreadAddress {
  planThread?: string;
  isPlan?: boolean;
  last?: { at: number; status: RunStatus; preview: string };
  draftFile?: string;
  title: string;
}

export interface ChatView {
  firstTask?: SpecialistId;
  project: string;
  projectUnavailable?: boolean;
  draftFiles: ChatFile[];
  thread: string;
  turns: Turn[];
}

export interface SendRequest extends ThreadAddress, WithMentions {
  ticketIds?: number[];
  fileIds?: string[];
  id: string;
  text: string;
}

// Automatic work has its own recovery action on the ticket or workflow.
const retryable = new Set<RunStatus>([
  "failed",
  "timeout",
  "interrupted",
  "stopped",
  "missing",
  "login",
  "throttled",
  "limit",
  "operationFailed",
  "networkError",
  "connectionLost",
  "invalidResponse",
  "resultRejected",
]);

export function retryMode(turn: Turn) {
  if (!turn.manual || !retryable.has(turn.status)) return;
  if (
    turn.review ||
    turn.status === "interrupted" ||
    turn.status === "timeout" ||
    turn.status === "connectionLost" ||
    turn.steps.some(
      (step) =>
        step.desktopAction ||
        [
          "command",
          "edit",
          "saved",
          "contact",
          "tool",
          "accessGranted",
          "teamAdded",
          "ticketsUpdated",
          "ticketsDeleted",
        ].includes(step.kind),
    )
  )
    return "confirm";
  return "direct";
}
