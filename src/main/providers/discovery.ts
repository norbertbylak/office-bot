import { tmpdir } from "node:os";
import type {
  Provider,
  ProviderInfo,
  LimitWindow,
} from "#shared/chat/providers";
import { callCli } from "./cli/cli-command";
import { executable } from "./cli/local-cli";
import { openStream } from "./cli/provider-process";
export function limitWindow(
  period: LimitWindow["period"],
  used: unknown,
  reset: unknown,
): LimitWindow[] {
  if (typeof used !== "number" || !Number.isFinite(used)) return [];
  const resetsAt =
    typeof reset === "string"
      ? Date.parse(reset)
      : typeof reset === "number"
        ? reset * 1000
        : NaN;
  return [
    {
      period,
      remaining: Math.max(0, Math.min(100, 100 - Math.round(used))),
      resetsAt: Number.isFinite(resetsAt) ? resetsAt : null,
    },
  ];
}

export async function cliVersion(file: string, signal: AbortSignal) {
  const { stdout, stderr } = await callCli(
    file,
    ["--version"],
    tmpdir(),
    signal,
  );
  return (stdout + "\n" + stderr).match(/\d+\.\d+\.\d+[\w.-]*/)?.[0] ?? null;
}

export async function discover(
  provider: Provider,
  shutdown: AbortSignal,
  args: string[],
  read: (
    stream: ReturnType<typeof openStream>,
    info: ProviderInfo,
  ) => Promise<void>,
  check?: (
    file: string,
    directory: string,
    signal: AbortSignal,
  ) => Promise<unknown>,
) {
  const info: ProviderInfo = { version: null, models: [], windows: [] };
  const signal = AbortSignal.any([shutdown, AbortSignal.timeout(16000)]);
  try {
    const file = await executable(provider);
    info.version = await cliVersion(file, signal);
    await check?.(file, tmpdir(), signal);
    const stream = openStream(file, args, tmpdir(), signal);
    try {
      await read(stream, info);
    } finally {
      stream.close();
    }
  } catch {
    // Offline or older CLIs may supply only a version or model list.
  }
  return info;
}
