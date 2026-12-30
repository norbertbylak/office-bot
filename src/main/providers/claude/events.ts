import { PendingApprovals } from "../cli/pending-approvals";
import { answerApproval } from "./approvals";
import { replyStream } from "../reply-stream";
import {
  SessionUnavailable,
  ProviderFailure,
  type ProviderTurn,
} from "../contract";
import { failure, fields, StreamClosed } from "../cli/provider-process";

type Frame = Record<string, unknown>;

function resultError(event: Frame) {
  const errors = Array.isArray(event.errors)
    ? event.errors.filter((value) => typeof value === "string")
    : [];
  return new Error([event.result, ...errors].join(" "));
}

function reportBlocks(event: Frame, turn: ProviderTurn) {
  const blocks = fields(event.message).content;
  if (!Array.isArray(blocks)) return;
  for (const raw of blocks) {
    const block = fields(raw);
    if (block.type !== "tool_use" || typeof block.name !== "string") continue;
    if (block.name === "StructuredOutput") {
      const { reply } = fields(block.input);
      if (!event.parent_tool_use_id && typeof reply === "string")
        turn.onReply?.(reply);
    } else turn.activity({ kind: "tool", detail: block.name });
  }
}

export async function readClaudeResult(
  next: () => Promise<Frame>,
  sessionId: string,
  turn: ProviderTurn,
  live = false,
  respond?: (message: Frame) => void,
  onCompaction?: () => void,
) {
  const approvals = new PendingApprovals(turn.signal);
  const measured = new Set<string>();
  let attached = false;
  let output: { index: number; write: (delta: string) => void } | undefined;
  try {
    for (;;) {
      const event = await next();
      turn.signal.throwIfAborted();
      if (event.type === "control_cancel_request") {
        approvals.cancel(event.request_id);
        continue;
      }
      if (event.type === "control_request") {
        if (
          !respond ||
          typeof event.request_id !== "string" ||
          (event.session_id && event.session_id !== sessionId)
        )
          throw new Error("Invalid control request");
        const id = event.request_id;
        void approvals.handle(
          id,
          (signal) => answerApproval(fields(event.request), turn, signal),
          (response) =>
            respond({
              type: "control_response",
              response: { subtype: "success", request_id: id, response },
            }),
        );
        continue;
      }
      if (
        event.type === "result" &&
        (event.is_error || event.subtype !== "success")
      )
        throw resultError(event);
      if (event.session_id !== sessionId) {
        if (event.session_id) throw new Error("Unexpected Claude session");
        continue;
      }
      if (!attached) {
        attached = true;
        turn.bind(sessionId);
        turn.activity({
          kind: turn.sessionId ? "resume" : "session",
          detail: "",
        });
      }
      if (
        event.type === "system" &&
        (event.subtype === "compact_boundary" || event.status === "compacting")
      )
        onCompaction?.();
      if (event.type === "result") return event.structured_output;
      if (event.type === "stream_event" && !event.parent_tool_use_id) {
        turn.progress?.("working");
        const blockEvent = fields(event.event);
        const block = fields(blockEvent.content_block);
        if (blockEvent.type === "message_start") output = undefined;
        if (
          blockEvent.type === "content_block_start" &&
          block.type === "tool_use" &&
          block.name === "StructuredOutput" &&
          typeof blockEvent.index === "number" &&
          turn.onReply
        ) {
          output = {
            index: blockEvent.index,
            write: replyStream(turn.onReply),
          };
        }
        if (output && blockEvent.index === output.index) {
          const delta = fields(blockEvent.delta);
          if (
            blockEvent.type === "content_block_delta" &&
            delta.type === "input_json_delta" &&
            typeof delta.partial_json === "string"
          )
            output.write(delta.partial_json);
          if (blockEvent.type === "content_block_stop") output = undefined;
        }
      }
      if (event.type === "assistant") {
        turn.progress?.("working");
        // Claude can emit one assistant block per tool with the same usage.
        const { id, usage } = fields(event.message);
        if (turn.onTokens && typeof id === "string" && !measured.has(id)) {
          const {
            input_tokens,
            output_tokens,
            cache_read_input_tokens: cached = 0,
            cache_creation_input_tokens: written = 0,
          } = fields(usage);
          if (
            typeof input_tokens === "number" &&
            typeof output_tokens === "number" &&
            typeof cached === "number" &&
            typeof written === "number"
          ) {
            measured.add(id);
            turn.onTokens({
              uncached: input_tokens + written,
              cached,
              output: output_tokens,
            });
          }
        }
        reportBlocks(event, turn);
      }
    }
  } catch (error) {
    if (turn.signal.aborted || error instanceof ProviderFailure) throw error;
    const message = error instanceof Error ? error.message : "";
    if (
      turn.sessionId &&
      !live &&
      !attached &&
      /no conversation found with session id/i.test(message)
    )
      throw new SessionUnavailable();
    if (
      /invalid (?:x-)?api[ _-]?key|authentication_error|invalid bearer token/i.test(
        message,
      )
    )
      throw new ProviderFailure("login");
    throw failure(
      message,
      error instanceof StreamClosed ? "connectionLost" : "failed",
    );
  } finally {
    approvals.close();
  }
}
