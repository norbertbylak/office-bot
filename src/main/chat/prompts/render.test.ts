import { expect, it } from "vitest";
import { renderPrompt, type PromptMode } from "./render";

it("expands trusted sections once and preserves user placeholders and replacement tokens as data", () => {
  const context = {
    name: "Juan\n{{guidance}}",
    instructions: "{{$&}} {{title}}",
    user: 'A line\n\n{"work":{}} {{context}} $&',
  };
  const modes: PromptMode[] = [
    "chat",
    "mobile",
    "manager",
    "peer",
    "delegated",
    "ticket",
    "repair",
    "report",
    "consultation",
    "revision",
    "workflow",
    "approval",
  ];
  for (const mode of modes) {
    const lines = renderPrompt(mode, context).split("\n");
    expect(JSON.parse(lines.pop()!)).toEqual(context);
    expect(lines.join("\n")).not.toMatch(/{{\w+}}/);
  }
});
