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

export interface StepDraft {
  project?: string;
  agentId: string;
  prompt: string;
  approval: boolean;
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
  source: string | null;
  next: number | null;
}

export interface Run {
  id: number;
  flowId: number;
  started: number;
  trigger: "manual" | "schedule";
  status:
    | "queued"
    | "working"
    | "waiting"
    | "complete"
    | "failed"
    | "stopped"
    | "workspace";
  index: number;
  chats: ThreadAddress[];
  summary: string;
  ticketId?: number;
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
