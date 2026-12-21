import { z } from "zod";
import { tool, text, optionalText } from "./catalog/definition";
import { collaboration, useProject } from "./catalog/collaboration";
import {
  createAgents,
  delegate,
  interactive,
  requestAccess,
} from "./catalog/interactive";

const assignment = [...collaboration, useProject] as const;
const chat = [...assignment, ...interactive] as const;

const setState = tool(
  "set_workflow_state",
  "Stage one string value for this workflow. Null removes it. Changes persist only after the entire run succeeds.",
  { key: text, value: optionalText },
);

const loops = {
  chat: z.union([...chat, delegate]).nullable(),
  manager: z.union([...chat, createAgents, requestAccess]).nullable(),
  ticket: z.union(assignment).nullable(),
  workflow: z.union([...collaboration, setState]).nullable(),
};

export const officeTools = { ...loops, delegated: createAgents.nullable() };

export function supportsToolLoop(mode: string): mode is keyof typeof loops {
  return Object.hasOwn(loops, mode);
}

export type OfficeTool = NonNullable<
  z.infer<
    typeof officeTools.chat | typeof officeTools.manager | typeof setState
  >
>;

// Every new tool must choose its execution boundary. Terminal changes are
// resolved with the final answer and never re-enter the provider loop.
export const policy = {
  use_project: "workspace",
  ask_agent: "read",
  create_agents: "terminal",
  request_access: "terminal",
  delegate_to_manager: "terminal",
  delete_tickets: "terminal",
  update_tickets: "terminal",
  read_tickets: "read",
  search_tickets: "read",
  attach_files: "write",
  set_workflow_state: "write",
  comment_ticket: "write",
  plan_ticket: "write",
  control_ticket: "write",
  set_statuses: "write",
  read_workflow: "read",
  edit_workflow: "write",
  control_workflow: "write",
  read_agent: "read",
  edit_agent: "write",
  provider_info: "read",
  select_model: "write",
  permissions: "read",
  search_guidance: "read",
  search_memory: "read",
  edit_memory: "write",
  search_history: "read",
  read_chat: "read",
  read_review: "read",
  list_shared: "read",
  read_shared: "read",
  progress: "read",
  decorate: "write",
  workspaces: "read",
  desktop: "button",
} as const satisfies Record<
  OfficeTool["name"],
  "read" | "write" | "button" | "terminal" | "workspace"
>;

type TerminalName = {
  [K in keyof typeof policy]: (typeof policy)[K] extends "terminal" ? K : never;
}[keyof typeof policy];
export type Terminal = Extract<OfficeTool, { name: TerminalName }>;
export function terminal(tool: OfficeTool): tool is Terminal {
  return policy[tool.name] === "terminal";
}
