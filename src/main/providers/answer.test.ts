import { it, expect } from "vitest";
import { answerFormats } from "./answer";
import { modelsFrom as codexModels } from "./codex/info";
import { modelsFrom as claudeModels } from "./claude/info";

it("rejects malformed control fields instead of interpreting string booleans as approval or queue choices", () => {
  const response = {
    reply: "Ready",
    tool: null,
    tickets: [],
    outcome: "done",
    handoffTo: null,
    askAgentId: null,
    question: null,
  };
  const ticket = {
    title: "Test",
    description: "",
    agentId: null,
    goal: null,
    backlog: false,
    after: [],
  };
  expect(
    answerFormats.ticket.parse({ ...response, tickets: [ticket] }).tickets,
  ).toEqual([ticket]);
  expect(() =>
    answerFormats.ticket.parse({
      ...response,
      tickets: [{ ...ticket, backlog: "false" }],
    }),
  ).toThrow();
  expect(() =>
    answerFormats.ticket.parse({
      ...response,
      question: { text: "OK?", suggestions: [], humanOnly: "true" },
    }),
  ).toThrow();
  expect(() =>
    answerFormats.ticket.parse({ ...response, outcome: "approved" }),
  ).toThrow();
});

it("blocks side effects outside the assigned mode at the CLI boundary", () => {
  const advice = { reply: "Ask the user", consultation: "escalate" };
  expect(answerFormats.consultation.parse(advice)).toEqual(advice);
  expect(() =>
    answerFormats.consultation.parse({ ...advice, tickets: [] }),
  ).toThrow();
  const chat = {
    reply: "OK",
    memories: [],
    tickets: [],
    approvalTitle: null,
    tool: null,
    workflow: null,
  };
  expect(answerFormats.manager.parse(chat)).toEqual(chat);
  expect(answerFormats.chat.parse(chat)).toEqual(chat);
  expect(() =>
    answerFormats.approval.parse({ reply: "Pending", outcome: "review" }),
  ).toThrow();
  expect(() =>
    answerFormats.workflow.parse({ reply: "Pending", tickets: [] }),
  ).toThrow();
  expect(() =>
    answerFormats.revision.parse({
      reply: "  ",
      outcome: "done",
      question: null,
    }),
  ).toThrow();
});

it("keeps vendor-specific effort fields and speed tiers while ignoring hidden and invalid models", () => {
  const common = { displayName: "Example", defaultReasoningEffort: "high" };
  const codex = {
    ...common,
    model: "selected",
    isDefault: true,
    supportedReasoningEfforts: [
      { reasoningEffort: "high" },
      null,
      { reasoningEffort: "--invalid" },
    ],
    serviceTiers: [{ id: "priority" }],
  };
  expect(
    codexModels([
      codex,
      { ...codex, hidden: true },
      { ...codex, model: "--other" },
    ]),
  ).toEqual([
    {
      id: "selected",
      label: "Example",
      isDefault: true,
      supportsFast: true,
      efforts: ["high"],
      defaultEffort: "high",
    },
  ]);
  expect(
    claudeModels([
      { ...common, value: "default", supportedEffortLevels: ["high", 1, ""] },
    ]),
  ).toEqual([
    {
      id: "default",
      label: "Example",
      isDefault: true,
      supportsFast: false,
      efforts: ["high"],
      defaultEffort: "high",
    },
  ]);
});
