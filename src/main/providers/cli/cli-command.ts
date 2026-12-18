import { execFile } from "node:child_process";
import { cliEnvironment } from "./local-cli";
import { ProviderFailure } from "../contract";
import { failure } from "./provider-process";

export function callCli(
  file: string,
  args: string[],
  cwd: string,
  signal: AbortSignal,
) {
  return new Promise<{ stdout: string; stderr: string }>((resolve, reject) => {
    const child = execFile(
      file,
      args,
      {
        cwd,
        signal,
        env: cliEnvironment(file),
        timeout: 300_000,
        maxBuffer: 4 * 1024 * 1024,
      },
      (error, stdout, stderr) => {
        if (!error) resolve({ stdout, stderr });
        else {
          const diagnostic = stdout + "\n" + stderr;
          reject(
            signal.aborted
              ? new ProviderFailure("stopped")
              : failure(diagnostic),
          );
        }
      },
    );
    child.stdin?.on("error", () => {
      /* An early CLI exit is reported by execFile. */
    });
    child.stdin?.end();
  });
}
