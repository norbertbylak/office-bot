import { trimWithMentions } from "../mentions";
import { z } from "zod";
import {
  ticketLimits,
  isAutomaticStatus,
  stages,
  type TicketDraft,
  type TicketReply,
  type TicketStatus,
} from "#shared/work/tickets";
import {
  workflowLimits,
  schedules,
  stepKinds,
  conditions,
} from "#shared/work/workflows";

// Check the raw input budget before trimming. Never persist extra fields from
// an editor, a ticket proposal or a previous workflow version.
const requiredText = (max: number) => z.string().max(max).trim().min(1);
const agentId = requiredText(200);
export const goalName = requiredText(ticketLimits.goalName).transform((name) =>
  name.normalize().replace(/\s+/gu, " "),
);
export const ticketTitle = requiredText(ticketLimits.title);

const statuses = z
  .array(
    z.object({
      id: z.string().regex(/^[a-z0-9-]{1,60}$/),
      label: requiredText(ticketLimits.statusLabel),
    }),
  )
  .max(ticketLimits.statuses);

export function validateStatuses(input: TicketStatus[]) {
  const rows = statuses.parse(input);
  const ids = new Set(rows.map((row) => row.id));
  const names = new Set(rows.map((row) => row.label.toLowerCase()));
  if (stages.some((id) => !ids.has(id)))
    throw new Error("Missing required status");
  if (ids.size !== rows.length || names.size !== rows.length)
    throw new Error("Duplicate status");
  return rows;
}

const ticket = z.object({
  project: z.string().nullable().optional(),
  title: ticketTitle,
  goalId: z.int().positive().nullable().optional(),
  description: z.string().max(ticketLimits.description).trim(),
  agentId: agentId.nullable(),
  dependsOn: z
    .array(z.int().positive())
    .max(ticketLimits.proposals)
    .default([]),
  status: z.string(),
});

export function validateTicket(input: TicketDraft, rows: TicketStatus[]) {
  const draft = ticket.parse(input);
  if (
    isAutomaticStatus(draft.status) ||
    !rows.some((row) => row.id === draft.status)
  )
    throw new Error("Invalid ticket");
  return { ...draft, ...trimWithMentions(input.description, input.mentions) };
}

export const workflowDraft = z.object({
  name: requiredText(workflowLimits.name),
  schedule: z.enum(schedules),
  minutes: z.int().min(1).max(workflowLimits.intervalMinutes),
  time: z.iso.time({ precision: -1 }),
  steps: z
    .array(
      z.object({
        kind: z.enum(stepKinds).optional(),
        agentId: agentId.or(z.literal("")),
        project: z.string().optional(),
        prompt: requiredText(workflowLimits.prompt),
        approval: z.boolean(),
      }),
    )
    .min(1)
    .max(workflowLimits.steps)
    .refine((steps) =>
      steps.every((step, index) => {
        if (step.kind !== "condition" && !step.agentId) return false;
        if (!step.kind || step.kind === "agent") return true;
        if (step.approval) return false;
        return (
          step.kind === "script" ||
          (index > 0 && conditions.some((value) => value === step.prompt))
        );
      }),
    ),
});

export const clarification = z.object({
  requestType: z.enum(["question", "materials", "decision"]).optional(),
  humanOnly: z.boolean().default(false),
  text: requiredText(ticketLimits.question),
  suggestions: z
    .array(requiredText(ticketLimits.suggestion))
    .max(ticketLimits.suggestions)
    .transform((values) => [...new Set(values)]),
});

const ticketReply = z.object({
  choice: z.string().nullable(),
  comment: z.string().max(ticketLimits.reply).trim(),
});

export function validateReply(input: TicketReply) {
  return {
    ...ticketReply.parse(input),
    ...trimWithMentions(input.comment, input.mentions),
  };
}
