import type { Revision } from "../work/revision";
import type { WithMentions } from "../office/mentions";
import type { TicketDraft, TicketFile, TicketReply } from "../work/tickets";
import type { FlowDraft, StepDraft } from "../work/workflows";

export interface ChatDraft extends WithMentions {
  text: string;
  tickets: number[];
  references: string[];
}

export interface WorkflowForm extends Omit<FlowDraft, "minutes" | "steps"> {
  minutes: string;
  enabled: boolean;
  steps: (StepDraft & { key: string; project: string })[];
}

export interface Drafts {
  [key: `chat:${string}`]: ChatDraft;
  [key: `ticket:${string}`]: TicketDraft & {
    uploads?: TicketFile[];
    removedFiles?: number[];
    newGoal?: string | undefined;
  };
  [key: `comment:${number}`]: { text: string } & WithMentions;
  [key: `answer:${string}`]: Omit<TicketReply, "files"> & {
    uploads?: TicketFile[];
  };
  [key: `workflow:${string}`]: WorkflowForm;
}

export type FileDraftKey = `ticket:${string}` | `answer:${string}`;

export function answerKey(ticket: Revision, questionId: number) {
  return `answer:${ticket.id}:${ticket.version}:${questionId}` as const;
}

export type DraftKey = keyof Drafts;
