import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { cliEnvironment } from "./local-cli";
import { ProviderFailure } from "../contract";

export function fields(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null
    ? (value as Record<string, unknown>)
    : {};
}

export class StreamClosed extends Error {}

export function failure(
  message: string,
  fallback: "failed" | "connectionLost" = "failed",
) {
  if (/rate.limit|usage.limit|quota.exceeded|hit your limit/i.test(message))
    return new ProviderFailure("limit");
  if (
    /not logged in|please (?:log|sign) in|authentication required|"loggedIn"\s*:\s*false/i.test(
      message,
    )
  )
    return new ProviderFailure("login");
  if (
    /ECONNRESET|ECONNREFUSED|ETIMEDOUT|ENOTFOUND|EAI_AGAIN|network error|connection (reset|refused)|fetch failed|stream disconnected/i.test(
      message,
    )
  )
    return new ProviderFailure("networkError");
  return new ProviderFailure(fallback);
}

// A single reader preserves CLI event order across request acknowledgements.
export function openStream(
  file: string,
  args: string[],
  cwd: string,
  signal?: AbortSignal,
  extraEnv?: NodeJS.ProcessEnv,
) {
  signal?.throwIfAborted();
  const child = spawn(file, args, {
    cwd,
    ...(signal && { signal }),
    env: { ...cliEnvironment(file), ...extraEnv },
    stdio: ["pipe", "pipe", "pipe"],
  });
  const lines = createInterface({ input: child.stdout, crlfDelay: Infinity });
  const messages = lines[Symbol.asyncIterator]();
  let diagnostic = "";
  child.stderr.setEncoding("utf8").on("data", (chunk: string) => {
    diagnostic = (diagnostic + chunk).slice(-4096);
  });
  const exit = new Promise<number | null>((resolve) => {
    child.once("error", () => {
      lines.close();
      resolve(null);
    });
    child.once("close", resolve);
  });
  let closing = false;
  function close() {
    if (closing) return;
    closing = true;
    lines.close();
    child.stdin.end();
    if (child.exitCode !== null || child.signalCode !== null) return;
    child.kill();
    const kill = setTimeout(() => child.kill("SIGKILL"), 2000).unref();
    void exit.then(() => clearTimeout(kill));
  }
  child.stdin.on("error", close);
  function write(value: unknown) {
    child.stdin.write(JSON.stringify(value) + "\n");
  }
  async function next() {
    const row = await messages.next();
    if (signal?.aborted)
      throw new ProviderFailure(
        signal.reason instanceof Error && signal.reason.name === "TimeoutError"
          ? "timeout"
          : "stopped",
      );
    if (row.done) {
      await exit;
      throw new StreamClosed(diagnostic);
    }
    try {
      return fields(JSON.parse(row.value));
    } catch {
      throw new ProviderFailure("invalidResponse");
    }
  }
  return {
    next,
    write,
    closed: exit,
    close,
  };
}
