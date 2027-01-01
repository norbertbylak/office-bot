import type { ProjectAccessService } from "../../workspace/project-access";
import { isDeepStrictEqual } from "node:util";
import type { DatabaseSync } from "node:sqlite";
import type { Revision } from "#shared/work/revision";
import {
  isActive,
  isLocalStep,
  nextDue,
  type Run,
  type Workflow,
  type FlowDraft,
} from "#shared/work/workflows";
import type { SendRequest } from "#shared/chat/conversation";
import { type ThreadAddress } from "#shared/workspace/locations";
import { transaction } from "../../db/database";
import { applyState, evaluateCondition, runScript } from "./local-step";
import { stepLocation } from "../../tools/projects";
import type { WorkflowJob } from "../job";
import { WorkflowRecords, RunRecords } from "../records";
import { workflowDraft } from "../validation";

// Text after the last local check cannot change its inputs. Keep all other
// fields in the comparison, including the agent, project and approval policy.
function samePipeline(previous: Workflow["steps"], next: Workflow["steps"]) {
  const lastLocal = previous.findLastIndex(isLocalStep);
  if (lastLocal < 0) return isDeepStrictEqual(previous, next);
  return (
    previous.length === next.length &&
    previous.every((step, index) => {
      const candidate = next[index]!;
      return isDeepStrictEqual(
        step,
        index <= lastLocal ? candidate : { ...candidate, prompt: step.prompt },
      );
    })
  );
}

export class WorkflowService {
  private readonly controllers = new Map<number, AbortController>();
  readonly flows;
  readonly runs;
  constructor(
    private readonly db: DatabaseSync,
    private readonly access: ProjectAccessService,
    private readonly onComplete: () => void,
  ) {
    this.flows = new WorkflowRecords(db);
    this.runs = new RunRecords(db);
  }

  recover() {
    for (const run of this.runs.active()) {
      if (run.status === "working")
        this.runs.save({ ...run, status: "failed" });
    }
  }

  save(
    {
      draft: input,
      enabled,
      current: expected,
    }: {
      draft: FlowDraft;
      enabled: boolean;
      current?: Revision;
    },
    now: number,
    origin?: SendRequest,
    fromAgent = Boolean(origin),
  ) {
    const draft = workflowDraft.parse(input);
    const source = origin?.id ?? null;
    const steps: Workflow["steps"] = [];
    for (const step of draft.steps) {
      const previous = steps.at(-1);
      if (step.kind === "condition" && previous) {
        steps.push({
          ...step,
          agentId: previous.agentId,
          project: previous.project,
        });
        continue;
      }
      const agentId = step.agentId;
      const project = origin
        ? stepLocation(this.access.locations(), origin, agentId, step.project)
        : step.project || this.access.current(agentId);
      this.access.require({ agentId, project });
      steps.push({ ...step, project, kind: step.kind ?? "agent" });
    }
    const flow = expected && this.flows.current(expected);
    if (flow && this.runs.busy(flow.id)) throw new Error("Workflow active");
    const unchanged = flow && samePipeline(flow.steps, steps);
    const needsReview =
      fromAgent &&
      steps.some((step) => step.kind === "script") &&
      (!unchanged || Boolean(flow?.needsReview));
    const sameSchedule =
      flow &&
      flow.schedule === draft.schedule &&
      flow.minutes === draft.minutes &&
      flow.time === draft.time;
    const next =
      !enabled || needsReview
        ? null
        : unchanged && sameSchedule && flow.next !== null
          ? flow.next
          : nextDue({ ...draft, steps }, now);
    if (flow) {
      const { state, checkpoints, ...config } = flow;
      this.flows.save({
        ...config,
        ...(unchanged && state && { state }),
        ...(unchanged && checkpoints && { checkpoints }),
        needsReview,
        ...draft,
        steps,
        next,
        version: flow.version + 1,
      });
      return { id: flow.id, version: flow.version + 1 };
    } else {
      const id = this.flows.add({
        ...draft,
        steps,
        next,
        source,
        needsReview,
        version: 1,
      });
      return { id, version: 1 };
    }
  }

  control(
    action: "run" | "pause" | "resume" | "delete",
    expected: Revision,
    now: number,
    input?: string,
  ) {
    if (
      input !== undefined &&
      (action !== "run" ||
        typeof input !== "string" ||
        input.length > 2000 ||
        input.includes("\0"))
    )
      throw new Error("Invalid workflow input");
    const flow = this.flows.current(expected);
    if (
      (action === "run" || action === "resume") &&
      flow.steps.some((step) => !step.agentId)
    )
      throw new Error("Unassigned workflow step");
    if (flow.needsReview && (action === "run" || action === "resume"))
      throw new Error("Review scripts in the workflow editor first");
    if (action === "run") {
      if (this.runs.busy(flow.id)) throw new Error("Already running");
      this.enqueue(flow, now, "manual", input);
    } else if (action === "delete") {
      if (this.runs.busy(flow.id)) throw new Error("Workflow active");
      this.db.prepare("DELETE FROM workflows WHERE id=?").run(flow.id);
    } else {
      this.flows.save({
        ...flow,
        next: action === "pause" ? null : nextDue(flow, now),
        version: flow.version + 1,
      });
    }
  }

  cancel(id: number) {
    const run = this.runs.get(id);
    if (!isActive(run)) throw new Error("Finished");
    this.runs.save({ ...run, status: "stopped" });
    this.controllers.get(id)?.abort();
    return run;
  }

  private enqueue(
    flow: Workflow,
    now: number,
    trigger: Run["trigger"],
    input?: string,
  ) {
    this.runs.add({
      flowId: flow.id,
      started: now,
      trigger,
      ...(input && { input }),
      status: "queued",
      index: 0,
      chats: [],
      scriptSources: flow.steps
        .filter((step) => step.kind === "script")
        .map(({ agentId, project }) => ({ agentId, project })),
      summary: "",
    });
  }

  schedule(now: number) {
    const due = this.flows.due(now);
    for (const flow of due) {
      if (flow.needsReview) continue;
      if (!this.runs.busy(flow.id)) this.enqueue(flow, now, "schedule");
      this.flows.save({ ...flow, next: nextDue(flow, now) });
    }
    return due.length > 0;
  }

  get hasActiveSteps() {
    return this.controllers.size > 0;
  }

  shutdown() {
    for (const controller of this.controllers.values()) controller.abort();
  }

  stageState(job: WorkflowJob, key: string, value: string | null) {
    const run = this.runs.get(job.run.id);
    if (
      run.status !== "working" ||
      run.index !== job.run.index ||
      job.kind !== "workflow"
    )
      throw new Error("Stale workflow step");
    const pendingState = applyState(run.pendingState ?? job.flow.state, {
      [key]: value,
    });
    this.runs.save({ ...run, pendingState });
    return { staged: key };
  }

  async executeLocal(job: WorkflowJob, dataDir: string) {
    const { run, step } = job;
    const controller = new AbortController();
    this.claim(job);
    this.controllers.set(run.id, controller);
    try {
      let result: Run;
      if (step.kind === "condition") {
        result = evaluateCondition(job);
      } else {
        const workspace = this.access.workspace(dataDir, job);
        if (
          step.kind !== "script" ||
          job.flow.needsReview ||
          !workspace.fullAccess ||
          workspace.readOnly
        ) {
          this.fail(job, true);
          return;
        }
        result = await this.access.whileInUse(job, () =>
          runScript(job, workspace.directory, controller.signal),
        );
      }
      if (controller.signal.aborted) return;
      transaction(this.db, () => {
        const current = this.runs.get(run.id);
        if (current.status !== "working" || current.index !== run.index) return;
        if (result.status === "failed" || result.status === "skipped")
          this.runs.save(result);
        else this.advance(result, job.flow);
      });
    } catch {
      if (!controller.signal.aborted) this.fail(job, false);
    } finally {
      this.controllers.delete(run.id);
    }
  }

  claim(job: WorkflowJob, chat?: ThreadAddress) {
    const run = this.runs.get(job.run.id);
    const local = isLocalStep(job.step);
    if (
      local === Boolean(chat) ||
      run.status !== "queued" ||
      run.index !== job.run.index
    )
      throw new Error("Stale workflow");
    this.runs.save({
      ...run,
      chats: chat
        ? [...run.chats, { ...chat, stepIndex: run.index }]
        : run.chats,
      status: "working",
    });
  }

  fail(job: WorkflowJob, workspace: boolean) {
    this.runs.save({
      ...job.run,
      status: workspace ? "workspace" : "failed",
    });
    if (workspace)
      this.flows.save({
        ...job.flow,
        next: null,
        version: job.flow.version + 1,
      });
  }

  advance(run: Run, flow: Workflow) {
    const done = run.index + 1 === flow.steps.length;
    const next = { ...run };
    delete next.ticketId;
    this.runs.save({
      ...next,
      status: done ? "complete" : "queued",
      index: done ? run.index : run.index + 1,
    });
    if (!done) return;
    if (run.pendingState || run.checkpoints) {
      // A schedule can be paused or moved while a run is in flight.
      const current = this.flows.get(flow.id);
      this.flows.save({
        ...current,
        ...(run.pendingState && { state: run.pendingState }),
        ...(run.checkpoints && {
          checkpoints: { ...current.checkpoints, ...run.checkpoints },
        }),
      });
    }
    this.onComplete();
  }
}
