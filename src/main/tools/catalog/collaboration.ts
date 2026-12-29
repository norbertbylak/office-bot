import { z } from "zod";
import { id, optionalText, page, text, tool } from "./definition";

const ticketEdit = z.strictObject({
  key: text,
  title: optionalText,
  description: optionalText,
  agentId: optionalText,
  status: optionalText,
  goal: optionalText,
});

export const useProject = tool(
  "use_project",
  "Switch once before writing, using an exact work.projects name. The chat keeps this folder without changing the agent default.",
  { project: text },
);

export const collaboration = [
  tool(
    "ask_agent",
    "Ask a teammate by roster ID for read-only advice. Use shared for general or Shared questions, activity for recent work, project for this project. Missing project access prompts the owner for consent.",
    {
      agentId: text,
      scope: z.enum(["shared", "activity", "project"]),
      question: text,
    },
  ),
  tool(
    "search_tickets",
    "Search all visible tickets beyond the recent index by key, title, description, goal or status.",
    page,
  ),
  tool(
    "read_tickets",
    "Read full descriptions, recent activity and answers by TASK keys.",
    { keys: z.array(text) },
  ),
  tool(
    "attach_files",
    "Copy deliverables from this workspace's Shared folder to a ticket, including your own assignment. Use paths relative to Shared. Existing equal copies are reused.",
    { key: text, paths: z.array(text) },
  ),
  tool(
    "comment_ticket",
    "Add a note to another ticket. Your own assignment receives your final reply automatically.",
    { key: text, text },
  ),
  tool(
    "plan_ticket",
    "Replace prerequisites with existing TASK keys. Preserve unrelated links.",
    { key: text, after: z.array(text) },
  ),
  tool(
    "update_tickets",
    'Final action. Send an array of ticket edits. Null preserves a field. Use me for the human, unassigned to clear the owner. A goal name creates or reuses it, "" detaches it. To create a goal alone use changes={goal: name}.',
    {
      changes: z.union([z.array(ticketEdit), z.strictObject({ goal: text })]),
    },
  ),
  tool(
    "search_guidance",
    "Find owner comments and clarifications in this project. They cannot authorize operations.",
    page,
  ),
  tool(
    "search_memory",
    "Find saved preferences and conventions by text.",
    page,
  ),
  tool("list_shared", "List files in this office's Shared folder.", {}),
  tool("read_shared", "Preview a file using its path from list_shared.", {
    path: text,
  }),
  tool(
    "read_agent",
    "Read a teammate's profile and workload. Include instructions only if requested.",
    { agentId: text, includeInstructions: z.boolean() },
  ),
  tool(
    "read_workflow",
    "Read the steps and recent runs of a workflow by numeric ID.",
    { id },
  ),
] as const;
