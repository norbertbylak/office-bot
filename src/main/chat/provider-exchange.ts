import { createHash } from "node:crypto";
import {
  SessionUnavailable,
  type ChatProvider,
  type ProviderTurn,
  type PromptSnapshot,
} from "../providers/contract";
import type { ToolResult } from "../tools/executor";
import {
  renderPrompt,
  type PromptContext,
  type PromptMode,
} from "./prompts/render";
import continuation from "./prompts/continue.md?raw";

function fingerprint(value: unknown) {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

// Compare replaceable blocks independently. Everything in the current request
// (including a repeated user message or attachment) always goes through.
export function assignmentPrompt(
  mode: PromptMode,
  profile: PromptContext,
  work: object,
  memories: unknown[],
  request: Record<string, unknown>,
  scope: object,
) {
  const snapshot = {
    profile: fingerprint([mode, scope, profile]),
    work: fingerprint(work),
    memories: fingerprint(memories),
  };
  const prompt = renderPrompt(mode, {
    ...profile,
    work,
    memories: memories.length ? memories : undefined,
    ...request,
  });
  return {
    prompt,
    snapshot,
    update(previous: PromptSnapshot) {
      if (
        previous.profile !== snapshot.profile ||
        request.conversationHandoff ||
        request.retry ||
        request.previousActions
      )
        return prompt;
      const changes = {
        work: previous.work === snapshot.work ? undefined : work,
        memories:
          previous.memories === snapshot.memories ? undefined : memories,
      };
      if (!changes.work && !changes.memories) return JSON.stringify(request);
      return (
        "New request. Replace any supplied work or memories in full.\n\n" +
        JSON.stringify({ ...changes, ...request })
      );
    },
  };
}

type Session = { id: string; lastTurn: string | null };

// A receipt alone continues only the current assignment in its bound session.
export function createExchange(
  provider: Pick<ChatProvider, "sendMessage">,
  turn: Omit<ProviderTurn, "sessionId" | "prompt">,
  currentSession: () => Session | undefined,
  fullPrompt: (after?: string | null) => ReturnType<typeof assignmentPrompt>,
) {
  let bound: string | undefined;

  return async (latest?: ToolResult, remaining?: number) => {
    const session = currentSession();
    const send = (resume?: Session) => {
      const incremental = latest && resume && resume.id === bound;
      const full = incremental ? undefined : fullPrompt(resume?.lastTurn);
      const prompt =
        full?.prompt ??
        continuation.trim() +
          "\n\n" +
          JSON.stringify({ toolResults: [latest], remaining });
      const images = turn.images ?? [];
      return provider.sendMessage({
        ...turn,
        sessionId: resume?.id,
        bind(id) {
          turn.bind(id);
          bound = id;
        },
        prompt,
        images: incremental ? [] : images,
        sessionInput(previous) {
          if (incremental && previous) {
            // Tool receipts can supersede both the board and recalled facts.
            return {
              prompt,
              images: [],
              snapshot: { profile: previous.profile },
            };
          }
          // Compaction or a cold resume can also happen between tool calls.
          const input = full ?? fullPrompt(resume?.lastTurn);
          return {
            snapshot: input.snapshot,
            prompt: previous && resume ? input.update(previous) : input.prompt,
            images,
          };
        },
      });
    };

    try {
      return await send(session);
    } catch (error) {
      // Only a rejected attachment is unambiguous. Never retry a started turn.
      if (
        !(error instanceof SessionUnavailable) ||
        !session ||
        turn.signal.aborted
      )
        throw error;
      turn.activity({ kind: "recover", detail: "" });
      return send();
    }
  };
}
