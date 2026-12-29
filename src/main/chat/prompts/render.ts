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
import board from "./board.md?raw";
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
  "repair" | "chat" | "manager" | "peer" | "delegated" | Job["kind"];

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

const sections = {
  repair: [repair],
  chat: [chat, projects, tools, board, team, tickets, automation],
  manager: [chat, projects, tools, board, ...hiring, tickets, automation],
  peer: [peer],
  delegated: [delegated, ...hiring],
  report: [report, tickets],
  ticket: [automatic, projects, ticket, question, tickets, board],
  consultation: [consultation],
  revision: [automatic, revision, question, approval],
  workflow: [automatic, workflow, tickets, board],
  approval: [automatic, workflow, approval],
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
    [base, ...parts]
      .map((section) => section.trim())
      .join("\n\n")
      .replace(/{{(\w+)}}/g, (_, key: string) => {
        if (!Object.hasOwn(limits, key))
          throw new Error("Unknown prompt limit: " + key);
        return String(limits[key]);
      }),
  ]),
);

export function renderPrompt(mode: PromptMode, context: object) {
  return instructions.get(mode) + "\n\n" + JSON.stringify(context);
}
