import { z } from "zod";
import { id, optionalText, page, text, tool } from "./definition";

export const useProject = tool(
  "use_project",
  "First action only. Switch this assignment to an exact work.projects name without changing the default.",
  { project: text },
);

export const collaboration = [
  tool(
    "ask_agent",
    "Ask a teammate by roster ID for read-only advice. Use shared for general or Shared questions, activity for their recent work, project for this project.",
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
    "Final action. Edit existing tickets atomically. Use null to preserve a field, me for the human, unassigned to clear the owner.",
    {
      changes: z.array(
        z.strictObject({
          key: text,
          title: optionalText,
          description: optionalText,
          agentId: optionalText,
          status: optionalText,
        }),
      ),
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
