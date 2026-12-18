import { constants } from "node:fs";
import { access } from "node:fs/promises";
import { homedir } from "node:os";
import { delimiter, dirname, isAbsolute, join } from "node:path";
import { isProvider, type Provider } from "#shared/chat/providers";
import { ProviderFailure } from "../contract";

export async function executable(provider: Provider) {
  if (!isProvider(provider)) throw new Error("Unknown provider");
  return findExecutable(provider);
}

export async function findExecutable(provider: Provider | "gh") {
  const search = [
    ...(process.env.PATH ?? "").split(delimiter).filter(isAbsolute),
    join(homedir(), ".local", "bin"),
    "/opt/homebrew/bin",
    "/usr/local/bin",
    "/Applications/ChatGPT.app/Contents/Resources/codex-cli/CodexCLI.app/Contents/MacOS",
    "/Applications/Codex.app/Contents/Resources",
  ];
  for (const directory of search) {
    const file = join(
      directory,
      process.platform === "win32" ? provider + ".exe" : provider,
    );
    try {
      await access(file, constants.X_OK);
      return file;
    } catch {
      /* Try the next installation. */
    }
  }
  throw new ProviderFailure("missing");
}

export function cliEnvironment(file: string) {
  const env: NodeJS.ProcessEnv = {};
  for (const key of [
    "HOME",
    "USERPROFILE",
    "LOCALAPPDATA",
    "APPDATA",
    "SystemRoot",
    "TMPDIR",
    "TEMP",
    "TMP",
    "LANG",
    "LC_ALL",
    "USER",
    "LOGNAME",
    "CODEX_HOME",
    "CLAUDE_CONFIG_DIR",
  ]) {
    if (process.env[key]) env[key] = process.env[key];
  }
  env.PATH = [
    dirname(file),
    ...(process.env.PATH ?? "").split(delimiter).filter(isAbsolute),
    "/opt/homebrew/bin",
    "/usr/local/bin",
    "/usr/bin",
    "/bin",
  ].join(delimiter);
  return env;
}
