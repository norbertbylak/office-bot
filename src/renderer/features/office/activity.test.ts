import { expect, it } from "vitest";
import type { OfficeActivity } from "#shared/office/activity";
import type { Ticket } from "#shared/work/tickets";
import { floorActivity } from "./activity";

const turn: OfficeActivity = {
  id: "two",
  thread: "second",
  agentId: "ada",
  project: "private",
  ticketId: 2,
  delegatedBy: "mira",
  status: "running",
  action: "edit",
  startedAt: 1,
  finishedAt: null,
};
const request: Ticket = {
  id: 1,
  title: "Release",
  version: 2,
  agentId: null,
  project: "private",
  description: "",
  source: null,
  note: "",
  chat: null,
  syncError: false,
  status: "question",
  questions: [
    { agentId: "ada", id: 1, text: "When?", suggestions: [], reply: null },
  ],
};

it("keeps all questions reachable while the same agent works on a new ticket", () => {
  const tickets = [request, { ...request, id: 3 }];
  const activity = floorActivity([turn], tickets);
  expect(activity.requests.map(({ ticket }) => ticket)).toEqual(tickets);
  expect(activity.badges.get("ada")?.state).toBe("answer");
  expect(activity.signals.work.get("ada")).toBe("writing");
  const after = floorActivity([turn], []);
  expect(after.badges.get("ada")?.conversation?.thread).toBe("second");
  expect(after.signals.visits.get("mira")?.host).toBe("ada");
});

it("does not celebrate a blocked ticket, an unanswered question or a superseded result", () => {
  const complete = {
    ...turn,
    ticketId: 1,
    status: "complete",
    finishedAt: 2,
  } as const;
  const blocked = { ...request, status: "blocked", agentId: "ada" };
  expect(floorActivity([complete], [request]).signals.celebrate.size).toBe(0);
  expect(floorActivity([complete], [blocked]).signals.celebrate.size).toBe(0);
  const done = { ...blocked, status: "done" };
  expect(floorActivity([complete], [done]).signals.celebrate.get("ada")).toBe(
    complete.id,
  );
  const busy = floorActivity([complete, turn], [done]);
  expect(busy.signals.celebrate.size).toBe(0);
  expect(busy.badges.get("ada")?.state).toBe("writing");
});

it("shows one handoff between different agents only while the next step runs", () => {
  const run = {
    id: 1,
    flowId: 1,
    started: 1,
    trigger: "manual",
    index: 1,
    summary: "",
    chats: [{ agentId: "theo", thread: "first", project: "private" }, turn],
  } as const;
  const activity = (status: "working" | "stopped") =>
    floorActivity([], [], [{ ...run, status, chats: [...run.chats] }]);
  expect(activity("working").signals.visits.get("theo")).toEqual({
    host: "ada",
    key: "second",
  });
  expect(activity("stopped").signals.visits.size).toBe(0);
});

it("routes a direct question to the recipient while keeping the sender's chat as the click target", () => {
  const active = {
    ...turn,
    ticketId: null,
    delegatedBy: null,
    partnerId: "theo",
    action: "contact" as const,
  };
  const room = floorActivity([active], []);
  expect(room.signals.visits.get("ada")).toEqual({
    host: "theo",
    key: turn.id,
  });
  expect(room.badges.get("ada")).toMatchObject({
    state: "asking",
    partner: "theo",
    conversation: { thread: turn.thread },
  });
  expect(
    floorActivity([{ ...active, status: "complete" }], []).signals.visits.size,
  ).toBe(0);
});

it("shows the worker visiting QA and QA visiting the report recipient only during those turns", () => {
  const implementation = { ...request, agentId: "theo", status: "done" };
  const review = {
    ...request,
    id: 2,
    agentId: "ada",
    status: "running",
    dependsOn: [1],
    creatorId: "mira",
  };
  expect(
    floorActivity([turn], [implementation, review]).signals.visits.get("theo")
      ?.host,
  ).toBe("ada");
  const report = {
    ...review,
    status: "done",
    report: { state: "running" as const },
  };
  expect(
    floorActivity(
      [{ ...turn, agentId: "mira" }],
      [implementation, report],
    ).signals.visits.get("ada")?.host,
  ).toBe("mira");
  expect(floorActivity([], [implementation, report]).signals.visits.size).toBe(
    0,
  );
});

it("sends the last worker to the next owner even when someone else created or commented on the ticket", () => {
  const ticket: Ticket = {
    ...request,
    id: 2,
    agentId: "ada",
    status: "running",
    questions: [],
    activity: [
      { kind: "handoff", authorId: "theo", toId: "ada", at: 1, text: "Verify" },
      { kind: "comment", authorId: null, at: 2, text: "@mira FYI" },
    ],
  };
  const { visits } = floorActivity([turn], [ticket]).signals;
  expect(visits.get("theo")?.host).toBe("ada");
  expect(visits.has("mira")).toBe(false);
});
