import { usesProviderTools } from "../../workspace/agent-workspace";
import { executable } from "../cli/local-cli";
import type { ChatProvider } from "../contract";
import { checkClaude } from "./auth";
import { readInfo } from "./info";
import { claudeSession, shutdownClaude } from "./session";

export const claudeProvider: ChatProvider = {
  async requireLogin(file, directory, signal) {
    await checkClaude(file, directory, signal);
  },
  readInfo,
  async sendMessage(turn) {
    const file = await executable("claude");
    const identity = await checkClaude(
      file,
      turn.workspace.directory,
      turn.signal,
      usesProviderTools(turn.workspace),
    );
    return claudeSession(file, turn, identity);
  },
  shutdown: shutdownClaude,
};
