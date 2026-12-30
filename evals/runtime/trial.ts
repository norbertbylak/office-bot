import { AssertionError } from "node:assert";
import { mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Provider } from "#shared/chat/providers";
import type { ChatProvider } from "../../src/main/providers/contract";
import { EvalOffice, ExecutionError } from "./office";
import { triage } from "../scenarios/triage";
import { delegation } from "../scenarios/delegation";
import { discussion } from "../scenarios/discussion";
import { collaboration, humanInTheLoop } from "../scenarios/consultation";
import { memory } from "../scenarios/memory";
import { access } from "../scenarios/access";
import { shared } from "../scenarios/shared";
import { team } from "../scenarios/team";
import { routing } from "../scenarios/routing";
import { recovery } from "../scenarios/recovery";
import { continuity, recurring } from "../scenarios/continuity";
import { plan } from "../scenarios/plan";
import { workflow, automation } from "../scenarios/workflow";

export const scenarios = {
  discussion,
  continuity,
  recurring,
  plan,
  recovery,
  routing,
  team,
  access,
  shared,
  delegation,
  triage,
  collaboration,
  "human-in-the-loop": humanInTheLoop,
  memory,
  workflow,
  automation,
};
export type Scenario = keyof typeof scenarios;

function trace(office: EvalOffice) {
  const { db, conversations } = office.store;
  // History intentionally hides advisor conversations in the application.
  const threads = db
    .prepare("SELECT id,agent,project FROM threads ORDER BY rowid")
    .all();
  return threads
    .flatMap((row) => {
      const address = {
        agentId: String(row.agent),
        project: String(row.project),
        thread: String(row.id),
      };
      return conversations.transcript(address).turns.map((turn) => ({
        ...turn,
        agent: address.agentId,
        thread: address.thread,
        changes: turn.review
          ? conversations.review(address, turn.id)
          : undefined,
      }));
    })
    .sort((a, b) => (a.startedAt ?? 0) - (b.startedAt ?? 0));
}

interface Options {
  scenario: Scenario;
  provider: Provider;
  signal: AbortSignal;
  send: ChatProvider["sendMessage"];
}

export async function trial({ scenario, provider, send, signal }: Options) {
  const started = Date.now();
  const root = mkdtempSync(join(realpathSync(tmpdir()), "office-eval-"));
  let office: EvalOffice | undefined;
  try {
    office = new EvalOffice(root, provider, send, signal, scenario === "team");
    let status: "pass" | "fail" | "error" = "pass";
    let reason = "";
    try {
      await scenarios[scenario](office);
    } catch (error) {
      status = error instanceof AssertionError ? "fail" : "error";
      reason =
        error instanceof ExecutionError
          ? "CLI / turn: " + error.message
          : String(error);
    }
    const turns = trace(office);
    const retries = turns.flatMap((turn) =>
      turn.steps.filter(
        (step) => step.kind === "rateLimitRetry" || step.kind === "retry",
      ),
    );
    const summary = {
      scenario,
      provider,
      status,
      reason,
      ms: Date.now() - started,
      calls: office.calls,
      promptBytes: office.promptBytes,
      schemaBytes: office.schemaBytes,
      tokens: office.tokens,
      retries: retries.length,
      rateLimits: retries.filter((step) => step.kind === "rateLimitRetry")
        .length,
      consultations: office.consultations,
      interventions: office.interventions,
    };
    return {
      summary,
      checkpoints: office.checkpoints,
      team: office.store.office().assignments.map(({ agent }) => agent),
      board: office.work.board(),
      turns,
    };
  } finally {
    office?.close();
    rmSync(root, { force: true, recursive: true });
  }
}

export type Trial = Awaited<ReturnType<typeof trial>>;
