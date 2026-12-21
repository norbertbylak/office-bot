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

it("round-trips agent and local steps for every chat role while keeping state writes inside workflows", () => {
  const agent = {
    agentId: "lead",
    project: "@private",
    prompt: "Review",
    approval: false,
  };
  const workflow = {
    name: "Review",
    schedule: "manual",
    minutes: 5,
    time: "09:00",
    enabled: false,
    runNow: false,
    steps: [
      { ...agent, kind: "script", prompt: "echo 1" },
      { ...agent, kind: "condition", prompt: "changed" },
      { ...agent, kind: "agent" },
    ],
  };
  const chat = {
    reply: "Ready",
    memories: [],
    tickets: [],
    approvalTitle: null,
    tool: null,
    workflow,
  };
  const tool = { name: "set_workflow_state", key: "cursor", value: "1" };
  for (const format of [answerFormats.chat, answerFormats.manager]) {
    expect(format.parse(chat).workflow).toEqual(workflow);
    expect(() => format.parse({ ...chat, workflow: null, tool })).toThrow();
  }
  expect(
    answerFormats.workflow.parse({
      reply: "Ready",
      outcome: "done",
      tickets: [],
      tool,
    }).tool,
  ).toEqual(tool);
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
