import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { z } from "zod";
import type { Run, WorkflowState } from "#shared/work/workflows";
import type { WorkflowJob } from "../job";

const maxOutput = 32 * 1024;
const statePatch = z.record(
  z.string().regex(/^[a-zA-Z][a-zA-Z0-9._-]{0,63}$/),
  z.string().nullable(),
);

export function applyState(current: WorkflowState = {}, patch: unknown) {
  const values = new Map(Object.entries(current));
  for (const [key, value] of Object.entries(statePatch.parse(patch))) {
    if (value === null) values.delete(key);
    else values.set(key, value);
  }
  const state = Object.fromEntries(values);
  if (values.size > 64 || Buffer.byteLength(JSON.stringify(state)) > 8192)
    throw new Error("Workflow state is too large");
  return state;
}

function parseOutput(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

export function evaluateCondition({ run, flow, step }: WorkflowJob): Run {
  if (step.prompt === "changed") {
    const hash = createHash("sha256").update(run.summary).digest("hex");
    if (flow.checkpoints?.[run.index] === hash)
      return { ...run, status: "skipped" };
    return { ...run, checkpoints: { ...run.checkpoints, [run.index]: hash } };
  }
  const value = parseOutput(run.summary);
  const present =
    value && typeof value === "object"
      ? Object.keys(value).length > 0
      : Boolean(value);
  return present === (step.prompt === "truthy")
    ? run
    : { ...run, status: "skipped" };
}

function scriptResult({ run, flow }: WorkflowJob, text: string): Run {
  const parsed = parseOutput(text);
  if (
    typeof parsed !== "object" ||
    !parsed ||
    !("output" in parsed) ||
    !("state" in parsed)
  )
    return { ...run, summary: text };
  try {
    return {
      ...run,
      summary:
        typeof parsed.output === "string"
          ? parsed.output
          : JSON.stringify(parsed.output),
      pendingState: applyState(run.pendingState ?? flow.state, parsed.state),
    };
  } catch {
    return { ...run, summary: "", status: "failed", scriptError: "state" };
  }
}

// Only reviewed shell source is executed. Earlier results and saved values
// cross the process boundary as data, never interpolated into the command.
export function runScript(
  job: WorkflowJob,
  cwd: string,
  signal: AbortSignal,
): Promise<Run> {
  const { step, run, flow } = job;
  signal.throwIfAborted();
  const child = spawn(
    "/bin/bash",
    ["--noprofile", "--norc", "-c", step.prompt],
    {
      cwd,
      detached: true,
      stdio: ["ignore", "pipe", "ignore"],
      env: {
        HOME: process.env.HOME,
        PATH: [
          process.env.PATH,
          "/opt/homebrew/bin",
          "/usr/local/bin",
          "/usr/bin",
          "/bin",
        ]
          .filter(Boolean)
          .join(":"),
        LANG: process.env.LANG ?? "en_US.UTF-8",
        OFFICE_BOT_STATE: JSON.stringify(run.pendingState ?? flow.state ?? {}),
        OFFICE_BOT_INPUT: run.summary,
        OFFICE_BOT_TRIGGER: run.trigger,
        OFFICE_BOT_RUN_INPUT: run.input ?? "",
      },
    },
  );
  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    let size = 0;
    let error: Run["scriptError"];
    function terminate(reason: Run["scriptError"]) {
      if (error) return;
      error = reason;
      if (child.pid) {
        try {
          process.kill(-child.pid, "SIGKILL");
        } catch {
          child.kill("SIGKILL");
        }
      }
    }
    const abort = () => terminate("exit");
    const timer = setTimeout(() => terminate("timeout"), 30_000);
    signal.addEventListener("abort", abort, { once: true });
    child.once("error", () => terminate("exit"));
    child.stdout.on("data", (chunk: Buffer) => {
      size += chunk.byteLength;
      if (size > maxOutput) terminate("output");
      else chunks.push(chunk);
    });
    child.once("close", (code) => {
      clearTimeout(timer);
      signal.removeEventListener("abort", abort);
      if (error || code !== 0) {
        resolve({
          ...run,
          status: "failed",
          summary: "",
          scriptError: error ?? "exit",
          ...(code && { exitCode: code }),
        });
        return;
      }
      resolve(scriptResult(job, Buffer.concat(chunks).toString("utf8").trim()));
    });
  });
}
