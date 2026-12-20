import {
  SessionUnavailable,
  type ChatProvider,
  type ProviderTurn,
} from "../providers/contract";
import type { ToolResult } from "../tools/executor";
import continuation from "./prompts/continue.md?raw";

type Session = { id: string; lastTurn: string | null };

// Only a session bound during this assignment has seen its instructions,
// attachments and previous tool results. A new assignment always starts fresh.
export function createExchange(
  provider: Pick<ChatProvider, "sendMessage">,
  turn: Omit<ProviderTurn, "sessionId" | "prompt">,
  currentSession: () => Session | undefined,
  fullPrompt: (after?: string | null) => string,
) {
  let bound: string | undefined;

  return async (latest?: ToolResult, remaining?: number) => {
    const session = currentSession();
    const send = (resume?: Session) => {
      const incremental = latest && resume && resume.id === bound;
      return provider.sendMessage({
        ...turn,
        sessionId: resume?.id,
        bind(id) {
          turn.bind(id);
          bound = id;
        },
        images: incremental ? [] : (turn.images ?? []),
        prompt: incremental
          ? continuation.trim() +
            "\n\n" +
            JSON.stringify({
              toolResults: [latest],
              remaining,
            })
          : fullPrompt(resume?.lastTurn),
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
