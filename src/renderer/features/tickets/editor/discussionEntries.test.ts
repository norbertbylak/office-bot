import { expect, it } from "vitest";
import type { Ticket, TicketQuestion } from "#shared/work/tickets";
import { discussionEntries } from "#shared/work/discussionEntries";

it("shows a stored result exactly once and keeps the outstanding question out of the reply history", () => {
  const question: TicketQuestion = {
    id: 1,
    agentId: "qa",
    text: "Which environment?",
    suggestions: [],
    reply: null,
  };
  const item: Ticket = {
    id: 1,
    version: 3,
    agentId: "qa",
    status: "done",
    project: null,
    source: null,
    chat: null,
    title: "Test",
    description: "",
    syncError: false,
    note: "Passed",
    completedAt: 4,
    questions: [{ ...question, reply: { choice: null, comment: "Test" } }],
  };
  expect(discussionEntries(item).map(({ text }) => text)).toEqual([
    "Passed",
    question.text,
  ]);
  const retry: Ticket = {
    ...item,
    status: "question",
    questions: [...item.questions!, { ...question, id: 2, at: 5 }],
    activity: [
      { kind: "comment", authorId: null, at: 3, text: "Check the logo" },
      { kind: "result", authorId: "qa", at: 4, text: "Passed" },
    ],
  };
  expect(discussionEntries(retry).map(({ text }) => text)).toEqual([
    "Passed",
    "Check the logo",
    question.text,
  ]);
  expect(discussionEntries({ ...retry, status: "done" })).toHaveLength(3);

  // Closing a proposal must not show a second copy of its summary.
  const proposal = discussionEntries({
    ...item,
    activity: [
      { kind: "handoff", authorId: "qa", toId: "me", at: 3, text: "Passed" },
    ],
  });
  expect(proposal.map(({ text }) => text)).toEqual(["Passed", question.text]);
});
