import { expect, it } from "vitest";
import type { Ticket, TicketQuestion } from "./tickets";
import { ownerGuidance } from "./guidance";

it("keeps decisions, material requests, advisor responses and approvals out of reusable owner guidance", () => {
  const q = {
    agentId: "worker",
    id: 2,
    text: "Which style?",
    suggestions: [],
    reply: { choice: null, comment: "Modern" },
    at: 5,
    answeredAt: 8,
  } satisfies TicketQuestion;
  const ticket: Ticket = {
    id: 3,
    version: 2,
    project: null,
    source: "one",
    status: "done",
    title: "Brand",
    agentId: "worker",
    description: "",
    chat: null,
    note: "",
    syncError: false,
    questions: [
      q,
      { ...q, requestType: "materials" },
      { ...q, requestType: "decision" },
      { ...q, isOutput: true },
      { ...q, consultation: { agentId: "peer" } },
    ],
    activity: [{ kind: "comment", authorId: null, text: "Classic", at: 6 }],
  };
  expect(ownerGuidance([ticket])).toEqual([
    { key: "TASK-3", question: "Which style?", text: "Modern", at: 8 },
    { key: "TASK-3", text: "Classic", at: 6 },
  ]);
});
