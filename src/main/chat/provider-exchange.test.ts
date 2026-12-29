import { expect, it } from "vitest";
import { assignmentPrompt } from "./provider-exchange";

it("replaces a changed board and explicitly clears recalled facts without dropping the new request", () => {
  const profile = { name: "Alex", instructions: "Review the plan" };
  const scope = { project: "website" };
  const request = { user: "What is blocked?" };
  const board = { ticketIndex: [{ key: "TASK-1", status: "waiting" }] };
  const start = assignmentPrompt(
    "chat",
    profile,
    board,
    ["old plan"],
    request,
    scope,
  );
  const next = assignmentPrompt(
    "chat",
    profile,
    { ticketIndex: [] },
    [],
    request,
    scope,
  );
  const data = (prompt: string): unknown =>
    JSON.parse(prompt.split("\n").at(-1)!);
  expect(data(next.update(start.snapshot))).toEqual({
    ...request,
    work: { ticketIndex: [] },
    memories: [],
  });
  expect(data(next.update(next.snapshot))).toEqual(request);
  const edited = assignmentPrompt(
    "chat",
    { ...profile, instructions: "Write the plan" },
    board,
    [],
    request,
    scope,
  );
  expect(edited.update(start.snapshot)).toBe(edited.prompt);
  const moved = assignmentPrompt("chat", profile, board, [], request, {
    project: "mobile",
  });
  expect(moved.update(start.snapshot)).toBe(moved.prompt);
});
