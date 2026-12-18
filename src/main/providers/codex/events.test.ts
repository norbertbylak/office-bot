import { expect, it, vi } from "vitest";
import { readTurn } from "./events";

const ids = { threadId: "chat", turnId: "current" };
const error = {
  message: "Reconnecting",
  codexErrorInfo: { responseTooManyFailedAttempts: { httpStatusCode: 429 } },
  additionalDetails: "private diagnostic",
};

it("keeps a throttled turn alive and ignores retries and output belonging to other turns", async () => {
  const activity = vi.fn();
  const progress = vi.fn();
  const retry = { ...ids, willRetry: true, error };
  const events = [
    { method: "error", params: { ...retry, threadId: "other" } },
    { method: "error", params: { ...retry, turnId: "older" } },
    { method: "error", params: retry },
    {
      method: "item/started",
      params: { ...ids, turnId: "older", item: { type: "fileChange" } },
    },
    {
      method: "item/completed",
      params: {
        ...ids,
        item: { type: "agentMessage", text: '{"reply":"ok"}' },
      },
    },
    {
      method: "turn/completed",
      params: { ...ids, turn: { id: ids.turnId, status: "completed" } },
    },
  ];
  const pending = events.values();
  const result = await readTurn({
    ...ids,
    activity,
    progress,
    receive: () => Promise.resolve(pending.next().value!),
  });
  expect(result).toEqual({ reply: "ok" });
  expect(progress.mock.calls).toEqual([["working"], ["retrying"], ["working"]]);
  expect(activity.mock.calls).toEqual([
    [{ kind: "rateLimitRetry", detail: "" }],
    [{ kind: "retryResumed", detail: "" }],
  ]);
});

it.each([
  error,
  { codexErrorInfo: "rateLimitExceeded" },
  { message: "HTTP 429" },
])(
  "recognizes throttling without assuming subscription exhaustion",
  async (reason) => {
    await expect(
      readTurn({
        ...ids,
        activity: vi.fn(),
        progress: vi.fn(),
        receive: () =>
          Promise.resolve({
            method: "turn/completed",
            params: {
              ...ids,
              turn: { id: ids.turnId, status: "failed", error: reason },
            },
          }),
      }),
    ).rejects.toMatchObject({ status: "throttled" });
  },
);

it("streams only reply text from the current answer item across JSON escape boundaries", async () => {
  const onReply = vi.fn();
  const start = (id: string, phase: string) => ({
    method: "item/started",
    params: { ...ids, item: { id, type: "agentMessage", phase, text: "" } },
  });
  const delta = (itemId: string, delta: string, turnId = ids.turnId) => ({
    method: "item/agentMessage/delta",
    params: { ...ids, itemId, delta, turnId },
  });
  const wire = '{"tool":{"reply":"nested"},"reply":"A\\nB\\u263a"}';
  const events = [
    start("status", "commentary"),
    delta("status", '{"reply":"comment"}'),
    start("answer", "final_answer"),
    delta("status", '{"reply":"wrong item"}'),
    delta("answer", '{"reply":"old"}', "older"),
    delta("answer", '{"tool":{"reply":"nested"},"reply":"A\\'),
    delta("answer", "nB\\u26"),
    delta("answer", '3a"}'),
    {
      method: "item/completed",
      params: {
        ...ids,
        item: { id: "answer", type: "agentMessage", text: wire },
      },
    },
    delta("answer", '{"reply":"late"}'),
    {
      method: "turn/completed",
      params: {
        threadId: ids.threadId,
        turn: { id: ids.turnId, status: "completed" },
      },
    },
  ].values();
  const result = await readTurn({
    ...ids,
    receive: () => Promise.resolve(events.next().value!),
    activity: vi.fn(),
    progress: undefined,
    onReply,
  });
  expect(onReply.mock.calls.flat()).toEqual(["A", "A\nB", "A\nB☺", "A\nB☺"]);
  expect(result).toEqual(JSON.parse(wire));
});

it.each([
  ["thread/closed", "connectionLost"],
  ["turn/completed", "invalidResponse"],
])(
  "distinguishes a missing answer from a broken connection on %s",
  async (method, status) => {
    await expect(
      readTurn({
        ...ids,
        receive: () =>
          Promise.resolve({
            method,
            params: { ...ids, turn: { id: ids.turnId, status: "completed" } },
          }),
        activity: vi.fn(),
        progress: undefined,
      }),
    ).rejects.toMatchObject({ status });
  },
);
