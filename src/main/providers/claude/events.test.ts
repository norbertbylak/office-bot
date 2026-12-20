import { answerFormats } from "../answer";
import { expect, it, vi } from "vitest";
import {
  SessionUnavailable,
  ProviderFailure,
  type ProviderTurn,
} from "../contract";
import { readClaudeResult } from "./events";

it("allows a missing-session retry only before Claude has attached", async () => {
  const turn: ProviderTurn = {
    workspace: { directory: ".", fullAccess: false },
    sessionId: "existing",
    signal: new AbortController().signal,
    response: answerFormats.chat,
    prompt: "hello",
    bind: vi.fn(),
    activity: vi.fn(),
  };
  const error = {
    type: "result",
    is_error: true,
    errors: ["No conversation found with session ID existing"],
  };
  const next = vi
    .fn<() => Promise<Record<string, unknown>>>()
    .mockResolvedValue(error);

  await expect(readClaudeResult(next, "existing", turn)).rejects.toBeInstanceOf(
    SessionUnavailable,
  );
  await expect(
    readClaudeResult(next, "existing", turn, true),
  ).rejects.toBeInstanceOf(ProviderFailure);
  expect(turn.bind).not.toHaveBeenCalled();
  next.mockResolvedValueOnce({ type: "system", session_id: "existing" });
  await expect(readClaudeResult(next, "existing", turn)).rejects.toBeInstanceOf(
    ProviderFailure,
  );
  expect(turn.bind).toHaveBeenCalledExactlyOnceWith("existing");
});

it("dismisses a cancelled Claude approval while still reading the stream and ignores a late grant", async () => {
  const decision = Promise.withResolvers<boolean>();
  const approve = vi.fn<NonNullable<ProviderTurn["approve"]>>(
    () => decision.promise,
  );
  const turn: ProviderTurn = {
    workspace: { directory: ".", fullAccess: true, automatic: false },
    signal: new AbortController().signal,
    response: answerFormats.chat,
    prompt: "run",
    bind: vi.fn(),
    activity: vi.fn(),
    approve,
  };
  const respond = vi.fn();
  const next = vi
    .fn<() => Promise<Record<string, unknown>>>()
    .mockResolvedValueOnce({
      type: "control_request",
      request_id: "1",
      request: {
        subtype: "can_use_tool",
        tool_name: "Bash",
        input: { command: "node verify.cjs" },
      },
    })
    .mockResolvedValueOnce({ type: "control_cancel_request", request_id: "1" })
    .mockResolvedValueOnce({
      type: "result",
      session_id: "session",
      subtype: "success",
      structured_output: { reply: "cancelled" },
    });
  await expect(
    readClaudeResult(next, "session", turn, false, respond),
  ).resolves.toEqual({ reply: "cancelled" });
  expect(approve.mock.calls[0]![2].aborted).toBe(true);
  decision.resolve(true);
  await new Promise<void>((resolve) => setImmediate(resolve));
  expect(respond).not.toHaveBeenCalled();
});

it("previews only the current top-level StructuredOutput block and returns the authoritative result", async () => {
  const onReply = vi.fn();
  const sessionId = "session";
  const start = (name: string, index: number) => ({
    type: "content_block_start",
    index,
    content_block: { type: "tool_use", name },
  });
  const delta = (partial_json: string, index: number) => ({
    type: "content_block_delta",
    index,
    delta: { type: "input_json_delta", partial_json },
  });
  const frame = (event: object, parent_tool_use_id: string | null = null) => ({
    type: "stream_event",
    session_id: sessionId,
    event,
    parent_tool_use_id,
  });
  const events = [
    frame(start("Bash", 0)),
    frame(delta('{"reply":"command"}', 0)),
    frame(start("StructuredOutput", 1)),
    frame(delta('{"reply":"nested"}', 1), "subagent"),
    frame(delta('{"reply":"other"}', 0)),
    frame(delta('{"reply":"First', 1)),
    frame(delta(' fragment","memories":[]}', 1)),
    frame({ type: "content_block_stop", index: 1 }),
    frame(delta('{"reply":"late"}', 1)),
    {
      type: "result",
      subtype: "success",
      session_id: sessionId,
      structured_output: { reply: "Final" },
    },
  ].values();
  const result = await readClaudeResult(
    () => Promise.resolve(events.next().value!),
    sessionId,
    {
      workspace: { directory: ".", fullAccess: false },
      signal: new AbortController().signal,
      response: answerFormats.chat,
      prompt: "hello",
      bind: vi.fn(),
      activity: vi.fn(),
      onReply,
    },
  );
  expect(onReply.mock.calls.flat()).toEqual(["First", "First fragment"]);
  expect(result).toEqual({ reply: "Final" });
});

it("reports a rejected credential as a login failure without exposing the diagnostic", async () => {
  const turn: ProviderTurn = {
    workspace: { directory: ".", fullAccess: false },
    signal: new AbortController().signal,
    response: answerFormats.chat,
    prompt: "hello",
    bind: vi.fn(),
    activity: vi.fn(),
  };
  const error = {
    type: "result",
    is_error: true,
    result: "Invalid API key (private diagnostic)",
  };
  await expect(
    readClaudeResult(() => Promise.resolve(error), "new", turn),
  ).rejects.toMatchObject({
    status: "login",
    message: "login",
  });
});
