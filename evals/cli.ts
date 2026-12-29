import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import {
  isProvider,
  defaultProvider,
  providerIds,
  type Provider,
} from "#shared/chat/providers";
import type { ProviderTurn } from "../src/main/providers/contract";
import { providerFor, shutdownProviders } from "../src/main/providers";
import { archiveCodexThreads } from "./runtime/codex";
import { report, trialRow } from "./runtime/report";
import { scenarios, trial, type Scenario, type Trial } from "./runtime/trial";

const names = Object.keys(scenarios) as Scenario[];
const usage = `pnpm evals [scenario ...] [--provider ${providerIds.join("|")}] [--repeat 1..10]
Scenarios: ${names.join(", ")}
Default: all scenarios once via ${defaultProvider}. Uses your local CLI subscription.`;

export function options(args: string[]) {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      provider: { type: "string", default: defaultProvider },
      repeat: { type: "string", default: "1" },
      help: { type: "boolean", short: "h" },
    },
  });
  const provider = values.provider;
  if (!isProvider(provider)) throw new Error("Unknown provider");
  if (!/^(?:[1-9]|10)$/.test(values.repeat))
    throw new Error("Invalid repeat count");
  const selected = positionals.map((name) => {
    if (!Object.hasOwn(scenarios, name))
      throw new Error("Unknown scenario: " + name);
    return name as Scenario;
  });
  if (new Set(selected).size !== selected.length)
    throw new Error("Duplicate scenario");
  return {
    provider,
    repeat: Number(values.repeat),
    help: values.help,
    selected: selected.length ? selected : names,
  } as const;
}

export async function runLiveTrial(
  scenario: Scenario,
  provider: Provider,
  signal: AbortSignal,
) {
  const adapter = providerFor(provider);
  const threads = new Set<string>();
  const send = (turn: ProviderTurn) =>
    adapter.sendMessage({
      ...turn,
      onNewThread: (id) => threads.add(id),
      activity(step) {
        turn.activity(step);
        if (step.kind === "rateLimitRetry")
          process.stdout.write("[rate limit · waiting] ");
        if (step.kind === "retry") process.stdout.write("[retry · waiting] ");
        if (step.kind === "retryResumed") process.stdout.write("[resumed] ");
      },
    });
  try {
    return await trial({ scenario, provider, signal, send });
  } finally {
    shutdownProviders();
    if (provider === "codex") await archiveCodexThreads(threads);
  }
}

export async function main(args: string[]) {
  let config: ReturnType<typeof options>;
  try {
    config = options(args);
  } catch (error) {
    console.error(String(error) + "\n" + usage);
    return 2;
  }
  if (config.help) {
    console.log(usage);
    return 0;
  }
  const { selected, provider, repeat } = config;
  const total = repeat * selected.length;
  const base = ".cache/evals";
  mkdirSync(base, { recursive: true });
  const directory = mkdtempSync(
    join(base, new Date().toISOString().replaceAll(":", "-") + "-"),
  );
  const rows: string[] = [];
  const results: Trial["summary"][] = [];
  console.log(`Office Bot · ${provider} · ${total} trial(s)\n${directory}`);
  const controller = new AbortController();
  const stop = () => controller.abort();
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
  try {
    rounds: for (let round = 1; round <= repeat; round++) {
      for (const scenario of selected) {
        process.stdout.write(`[${results.length + 1}/${total}] ${scenario} … `);
        const result = await runLiveTrial(
          scenario,
          provider,
          controller.signal,
        );
        const { summary } = result;
        results.push(summary);
        rows.push(trialRow(result, round));
        const file = join(directory, `${round}-${scenario}.json`);
        writeFileSync(file, JSON.stringify(result, null, 2));
        const { first, continuation, measuredCalls } = summary.tokens;
        const tokens = measuredCalls
          ? `${first.uncached + continuation.uncached} uncached / ${first.cached + continuation.cached} cached input (${measuredCalls}/${summary.calls} calls)`
          : "tokens unavailable";
        console.log(
          `${summary.status.toUpperCase()} · ${(summary.ms / 1000).toFixed(1)}s · ${summary.calls} calls · ${summary.consultations} consultations · ${summary.interventions} human · ${tokens}`,
        );
        if (summary.reason) console.error(summary.reason);
        if (controller.signal.aborted || summary.status === "error")
          break rounds;
      }
    }
  } finally {
    process.off("SIGINT", stop);
    process.off("SIGTERM", stop);
  }
  writeFileSync(join(directory, "report.html"), report(results, total, rows));
  const passed = results.filter((r) => r.status === "pass").length;
  const skipped = total - results.length;
  writeFileSync(
    join(directory, "summary.json"),
    JSON.stringify(
      { provider, repeat, total, passed, skipped, results },
      null,
      2,
    ),
  );
  console.log(
    `\n${passed}/${results.length} passed · ${skipped} skipped · ${directory}/report.html`,
  );
  if (controller.signal.aborted) return 130;
  if (results.some((r) => r.status === "error")) return 2;
  return passed === total ? 0 : 1;
}
