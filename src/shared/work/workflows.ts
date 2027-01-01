import type { ThreadAddress } from "../workspace/locations";
import type { Revision } from "./revision";

export const workflowLimits = {
  name: 120,
  intervalMinutes: 10_080,
  steps: 12,
  prompt: 8_000,
} as const;

export const schedules = ["manual", "interval", "daily", "weekdays"] as const;

export type Schedule = (typeof schedules)[number];

export const stepKinds = ["agent", "script", "condition"] as const;
export const conditions = ["truthy", "falsy", "changed"] as const;
export type StepKind = (typeof stepKinds)[number];
export type WorkflowState = Record<string, string>;

export interface StepDraft {
  kind?: StepKind | undefined;
  project?: string;
  agentId: string;
  prompt: string;
  approval: boolean;
}

export function isLocalStep(step: StepDraft) {
  return step.kind === "script" || step.kind === "condition";
}

export interface FlowDraft {
  name: string;
  schedule: Schedule;
  minutes: number;
  time: string;
  steps: StepDraft[];
}

export interface Workflow extends FlowDraft, Revision {
  steps: (StepDraft & { project: string })[];
  needsReview?: boolean;
  state?: WorkflowState;
  checkpoints?: WorkflowState;
  source: string | null;
  next: number | null;
}

export interface Run {
  id: number;
  flowId: number;
  started: number;
  trigger: "manual" | "schedule";
  input?: string;
  status:
    | "queued"
    | "working"
    | "waiting"
    | "skipped"
    | "complete"
    | "failed"
    | "stopped"
    | "workspace";
  index: number;
  chats: (ThreadAddress & { stepIndex?: number })[];
  scriptSources?: { agentId: string; project: string }[];
  summary: string;
  ticketId?: number;
  pendingState?: WorkflowState;
  checkpoints?: WorkflowState;
  scriptError?: "timeout" | "output" | "exit" | "state";
  exitCode?: number;
}

export function nextDue(flow: FlowDraft, now: number) {
  if (flow.schedule === "manual") return null;
  if (flow.schedule === "interval") return now + flow.minutes * 60_000;
  const date = new Date(now);
  const hour = Number(flow.time.slice(0, 2));
  const minute = Number(flow.time.slice(3));
  date.setHours(hour, minute, 0, 0);
  while (
    date.getTime() <= now ||
    (flow.schedule === "weekdays" && [0, 6].includes(date.getDay()))
  ) {
    date.setDate(date.getDate() + 1);
    date.setHours(hour, minute, 0, 0);
  }
  return date.getTime();
}

export function isActive(run: Run) {
  return ["queued", "working", "waiting"].includes(run.status);
}
