import type { PromptSnapshot, ProviderTurn } from "../contract";

// Lives exactly as long as one loaded native conversation.
export class SessionInput {
  private snapshot: PromptSnapshot | undefined;

  reset() {
    this.snapshot = undefined;
  }

  prepare(turn: ProviderTurn): ProviderTurn {
    const input = turn.sessionInput?.(this.snapshot);
    this.snapshot = input?.snapshot;
    return input
      ? { ...turn, prompt: input.prompt, images: input.images }
      : turn;
  }
}
