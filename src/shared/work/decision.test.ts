import { canAnswer, outputQuestion } from "./decision";
import { expect, it } from "vitest";

it("requires a deliberate choice on an output and actionable feedback for changes", () => {
  const question = outputQuestion(1, "agent", "Ready");
  expect(canAnswer(question, { choice: null, comment: "Approve" })).toBe(false);
  expect(canAnswer(question, { choice: "changes", comment: "  " })).toBe(false);
  expect(canAnswer(question, { choice: "changes", comment: "Add dates" })).toBe(
    true,
  );
  expect(canAnswer(question, { choice: "approve", comment: "" })).toBe(true);
});

it("never silently truncates a deliverable before approval", () => {
  expect(() => outputQuestion(1, "agent", " ")).toThrow();
  expect(() => outputQuestion(1, "agent", "a".repeat(50_001))).toThrow();
});
