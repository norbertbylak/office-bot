import type { WorkStep } from "#shared/chat/conversation";
import { ProviderFailure, type ProviderTurn } from "../contract";
import { fields } from "../cli/provider-process";
import { replyStream } from "../reply-stream";
import { codexFailure } from "./failure";

function itemActivity(item: Record<string, unknown>): WorkStep | undefined {
  switch (item.type) {
    case "reasoning": {
      const summary = Array.isArray(item.summary)
        ? item.summary
            .filter((s): s is string => typeof s === "string")
            .join("\n")
        : "";
      if (summary) return { kind: "summary", detail: summary };
      break;
    }
    case "agentMessage":
      if (
        item.phase === "commentary" &&
        typeof item.text === "string" &&
        item.text.trim()
      )
        return { kind: "comment", detail: item.text };
      break;
    case "commandExecution": {
      const action = fields(
        Array.isArray(item.commandActions) ? item.commandActions[0] : null,
      );
      if (action.type === "read")
        return {
          kind: "read",
          detail: typeof action.name === "string" ? action.name : "",
        };
      if (action.type === "search" || action.type === "listFiles")
        return { kind: "search", detail: "" };
      return { kind: "command", detail: "" };
    }
    case "fileChange":
      return { kind: "edit", detail: "" };
    case "webSearch":
      return { kind: "search", detail: "" };
    case "mcpToolCall":
    case "dynamicToolCall":
      return {
        kind: "tool",
        detail: typeof item.tool === "string" ? item.tool : "",
      };
  }
  return undefined;
}

type Frame = Record<string, unknown>;

interface TurnEvents {
  threadId: string;
  turnId: string;
  receive: () => Promise<Frame>;
  activity: ProviderTurn["activity"];
  progress: ProviderTurn["progress"];
  onReply?: ProviderTurn["onReply"];
  onTokens?: ProviderTurn["onTokens"];
}

export async function readTurn({
  threadId,
  turnId,
  receive,
  activity,
  progress,
  onReply,
  onTokens,
}: TurnEvents) {
  progress?.("working");
  let retrying = false;
  let lastTotal = 0;
  let answer: unknown;
  let stream: { id: string; write: (delta: string) => void } | undefined;
  const reported = new Set<string>();
  for (;;) {
    const event = await receive();
    const params = fields(event.params);
    if (params.threadId !== threadId) continue;

    if (event.method === "thread/closed")
      throw new ProviderFailure("connectionLost");
    if (event.method === "turn/completed") {
      const completed = fields(params.turn);
      if (completed.id !== turnId) continue;
      if (completed.status === "interrupted")
        throw new ProviderFailure("stopped");
      if (completed.status !== "completed") throw codexFailure(completed.error);
      if (answer === undefined) throw new ProviderFailure("invalidResponse");
      return answer;
    }

    if (params.turnId !== turnId) continue;
    if (event.method === "thread/tokenUsage/updated" && onTokens) {
      const usage = fields(params.tokenUsage);
      const total = fields(usage.total).totalTokens;
      const { inputTokens, cachedInputTokens, outputTokens } = fields(
        usage.last,
      );
      if (
        typeof total === "number" &&
        total > lastTotal &&
        typeof inputTokens === "number" &&
        typeof cachedInputTokens === "number" &&
        typeof outputTokens === "number"
      ) {
        lastTotal = total;
        onTokens({
          uncached: inputTokens - cachedInputTokens,
          cached: cachedInputTokens,
          output: outputTokens,
        });
      }
      continue;
    }
    if (event.method === "error" && params.willRetry === true) {
      const status = codexFailure(params.error).status;
      const limited = status === "limit" || status === "throttled";
      progress?.("retrying");
      retrying = true;
      activity({ kind: limited ? "rateLimitRetry" : "retry", detail: "" });
      continue;
    }
    if (typeof event.method !== "string" || !event.method.startsWith("item/"))
      continue;
    progress?.("working");
    if (retrying) {
      retrying = false;
      activity({ kind: "retryResumed", detail: "" });
    }
    if (event.method === "item/agentMessage/delta") {
      if (
        stream &&
        params.itemId === stream.id &&
        typeof params.delta === "string"
      )
        stream.write(params.delta);
      continue;
    }
    if (event.method !== "item/started" && event.method !== "item/completed")
      continue;
    const item = fields(params.item);
    if (
      event.method === "item/started" &&
      item.type === "agentMessage" &&
      item.phase !== "commentary" &&
      typeof item.id === "string" &&
      onReply
    ) {
      stream = { id: item.id, write: replyStream(onReply) };
      if (typeof item.text === "string") stream.write(item.text);
    }
    if (
      event.method === "item/completed" &&
      item.type === "agentMessage" &&
      item.phase !== "commentary" &&
      typeof item.text === "string"
    ) {
      stream = undefined;
      try {
        answer = JSON.parse(item.text) as unknown;
      } catch {
        // An unphased message can precede the final structured answer.
        answer = undefined;
      }
      const { reply } = fields(answer);
      if (typeof reply === "string") onReply?.(reply);
    }

    const id = typeof item.id === "string" ? item.id : undefined;
    if (id && reported.has(id)) continue;
    const step = itemActivity(item);
    if (!step) continue;
    activity(step);
    if (id) reported.add(id);
  }
}
