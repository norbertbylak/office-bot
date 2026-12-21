import type { Job } from "../work/job";
import type { SendRequest, WorkStep } from "#shared/chat/conversation";
import type { Ticket, TicketStatus } from "#shared/work/tickets";
import type { Workflow } from "#shared/work/workflows";
import type { WorkCommand } from "#shared/work/board";
import type { NotifyWorkspace } from "#shared/workspace/bridge";
import type { WorkspaceStore } from "../db/workspace-store";
import type { Confirmation } from "#shared/workspace/locations";
import type { OfficeTool } from "./registry";

export type Operation<Name extends OfficeTool["name"]> = Extract<
  OfficeTool,
  { name: Name }
>;

export interface Session {
  store: WorkspaceStore;
  request: SendRequest;
  job?: Job | undefined;
  dataDir: string;
  signal: AbortSignal;
  changed: NotifyWorkspace;
  activity: (step: WorkStep) => void;
  consult: (tool: Operation<"ask_agent">) => Promise<{
    agentId: string;
    name: string;
    reply: string;
  }>;
  confirm: (confirmation: Confirmation, question: string) => Promise<void>;
  selection: Map<string, Ticket>;
  flows: Workflow[];
  statuses: TicketStatus[];
  change: (command: WorkCommand) => void;
}

export function page<T>(items: T[], offset: number, limit = 20) {
  if (!Number.isSafeInteger(offset) || offset < 0)
    throw new Error("Invalid page");
  return {
    items: items.slice(offset, offset + limit),
    next: offset + limit < items.length ? offset + limit : null,
  };
}
