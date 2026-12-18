import { onCodexUsage } from "./usage";
import { readInfo } from "./info";
import { homedir } from "node:os";
import { callCli } from "../cli/cli-command";
import { executable } from "../cli/local-cli";
import { ConfigurationFailure, ProviderFailure } from "../contract";
import type { ChatProvider } from "../contract";
import { codexSession, shutdownCodex } from "./runtime";

async function requireSubscription(
  file: string,
  directory: string,
  signal: AbortSignal,
) {
  const login = await callCli(file, ["login", "status"], directory, signal);
  const status = login.stdout + "\n" + login.stderr;
  if (/^Logged in using ChatGPT\s*$/m.test(status)) return;
  if (/^Logged in using an API key/i.test(status.trim()))
    throw new ConfigurationFailure();
  if (/not logged in/i.test(status)) throw new ProviderFailure("login");
  throw new ProviderFailure("invalidResponse");
}

export const codexProvider: ChatProvider = {
  requireLogin: requireSubscription,
  readInfo,
  onUsage: onCodexUsage,
  async sendMessage(turn) {
    const file = await executable("codex");
    await requireSubscription(file, turn.workspace.directory, turn.signal);
    return turn.response.parse(await codexSession(file, turn));
  },
  shutdown: shutdownCodex,
  async signIn(signal) {
    shutdownCodex();
    await callCli(await executable("codex"), ["login"], homedir(), signal);
  },
};
