import type { WithMentions } from "../office/mentions";
import type { Revision } from "./revision";
import type {
  Ticket,
  TicketStatus,
  TicketDraft,
  Clarification,
  TicketReply,
} from "./tickets";
import type { FlowDraft, Workflow, Run } from "./workflows";

export interface Goal {
  id: number;
  name: string;
}

export interface WorkBoard {
  goals: Goal[];
  statuses: TicketStatus[];
  tickets: Ticket[];
  workflows: Workflow[];
  runs: Run[];
}

export interface TicketComment extends WithMentions {
  type: "comment";
  recipientId?: string | undefined;
  current: Revision;
  position: number;
  text: string;
}

export type WorkCommand =
  | {
      type: "ticket";
      draft: TicketDraft;
      newGoal?: string;
      current?: Revision;
      removedFiles?: number[];
      uploads?: { key: string; ids: number[] };
    }
  | { type: "takeQuestion"; current: Revision }
  | TicketComment
  | { type: "deleteTicket"; current: Revision; position: number }
  | { type: "resumeTicket"; current: Revision }
  | { type: "pauseTicket"; current: Revision }
  | { type: "retryReport"; current: Revision }
  | { type: "retryRevision"; current: Revision }
  | {
      type: "answerTicket";
      current: Revision;
      reply: Omit<TicketReply, "files">;
      uploadIds?: number[];
    }
  | { type: "queue"; tickets: Revision[] }
  | { type: "statuses"; statuses: TicketStatus[]; previous: TicketStatus[] }
  | { type: "workflow"; draft: FlowDraft; enabled: boolean; current?: Revision }
  | {
      type: "run" | "pause" | "resume" | "delete";
      current: Revision;
      input?: string;
    }
  | { type: "cancel"; runId: number };

export interface WorkAnswer {
  consultation?: "answer" | "escalate" | null;
  approvalTitle?: string | null;
  tickets?: (Pick<TicketDraft, "title" | "description" | "agentId"> & {
    goal?: string | null;
    backlog?: boolean;
    after?: string[];
  })[];
  handoffTo?: string | null;
  askAgentId?: string | null;
  question?: Clarification | null;
  workflow?: (FlowDraft & { enabled?: boolean; runNow?: boolean }) | null;
  outcome?: "handoff" | "done" | "review" | "blocked" | null;
}
