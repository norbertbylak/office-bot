import type { Provider } from "#shared/chat/providers";
import { profileLimits } from "#shared/office/team";
import {
  recommendations,
  specialists,
  specialistIds,
} from "#shared/office/specialists";
import { chatLimits } from "#shared/chat/conversation";
import { ticketLimits } from "#shared/work/tickets";
import { workflowLimits } from "#shared/work/workflows";
import type { Job } from "../../work/job";
import repair from "./repair.md?raw";
import base from "./agent.md?raw";
import workspace from "./workspace.md?raw";
import provider from "./provider.md?raw";
import board from "./board.md?raw";
import mobile from "./mobile.md?raw";
import tools from "./tools.md?raw";
import team from "./team.md?raw";
import automation from "./automation.md?raw";
import peer from "./peer.md?raw";
import delegated from "./delegated.md?raw";
import projects from "./projects.md?raw";
import chat from "./chat.md?raw";
import manager from "./manager.md?raw";
import tickets from "./tickets.md?raw";
import automatic from "./automatic.md?raw";
import question from "./question.md?raw";
import report from "./report.md?raw";
import ticket from "./ticket.md?raw";
import consultation from "./consultation.md?raw";
import workflow from "./workflow.md?raw";
import revision from "./revision.md?raw";
import approval from "./approval.md?raw";

export type PromptMode =
  "repair" | "mobile" | "chat" | "manager" | "peer" | "delegated" | Job["kind"];

const hiring = [
  manager,
  specialistIds
    .map((id) => {
      const { jobTitle, name, skills, recommendedTools } = specialists[id];
      const optional = recommendedTools.map(
        (tool) => recommendations[tool].name,
      );

      return `${id} — ${jobTitle} (${name}) — ${skills.join(", ")} — ${optional.join(", ")}`;
    })
    .join("\n"),
];

const agent = [base, workspace];
const interactive = [...agent, chat, projects, tools, board];
const sections = {
  repair: [repair],
  mobile: [...agent, chat, mobile, board, tickets],
  chat: [...interactive, team, tickets, automation],
  manager: [...interactive, ...hiring, tickets, automation],
  peer: [...agent, peer],
  delegated: [base, delegated, ...hiring],
  report: [...agent, report, tickets],
  ticket: [...agent, automatic, projects, ticket, question, tickets, board],
  consultation: [...agent, consultation],
  revision: [...agent, automatic, revision, question, approval],
  workflow: [...agent, automatic, workflow, tickets, board],
  approval: [...agent, automatic, workflow, approval],
} satisfies Record<PromptMode, string[]>;

const limits: Record<string, number> = {
  ...chatLimits,
  ...profileLimits,
  ...ticketLimits,
  ...workflowLimits,
};

const instructions = new Map(
  Object.entries(sections).map(([mode, parts]) => [
    mode,
    parts
      .map((section) => section.trim())
      .join("\n\n")
      .replace(/{{(\w+)}}/g, (_, key: string) => {
        if (!Object.hasOwn(limits, key))
          throw new Error("Unknown prompt limit: " + key);
        return String(limits[key]);
      }),
  ]),
);

export interface PromptContext {
  cli?: { provider: Provider; providerTools: boolean };
  [key: string]: unknown;
}

export function renderPrompt(mode: PromptMode, context: PromptContext) {
  const nativeTools = context.cli?.providerTools
    ? provider.trim() + "\n\n"
    : "";
  return (
    instructions.get(mode) + "\n\n" + nativeTools + JSON.stringify(context)
  );
}
