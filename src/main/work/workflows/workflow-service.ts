import type { ProjectAccessService } from "../../workspace/project-access";
import type { DatabaseSync } from "node:sqlite";
import type { Revision } from "#shared/work/revision";
import {
  isActive,
  nextDue,
  type Run,
  type Workflow,
  type FlowDraft,
} from "#shared/work/workflows";
import type { SendRequest } from "#shared/chat/conversation";
import { type ThreadAddress } from "#shared/workspace/locations";
import { stepLocation } from "../../tools/projects";
import type { WorkflowJob } from "../job";
import { WorkflowRecords, RunRecords } from "../records";
import { workflowDraft } from "../validation";

export class WorkflowService {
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
  ) {
    const draft = workflowDraft.parse(input);
    const source = origin?.id ?? null;
    const steps = draft.steps.map((step) => {
      const agentId = step.agentId;
      const project = origin
        ? stepLocation(this.access.locations(), origin, agentId, step.project)
        : step.project || this.access.current(agentId);
      this.access.require({ agentId, project });
      return { ...step, project };
    });
    const next = enabled ? nextDue({ ...draft, steps }, now) : null;
    if (expected) {
      const flow = this.flows.current(expected);
      if (this.runs.busy(flow.id)) throw new Error("Workflow active");
      this.flows.save({
        ...flow,
        ...draft,
        steps,
        next,
        version: flow.version + 1,
      });
      return { id: flow.id, version: flow.version + 1 };
    } else {
      const id = this.flows.add({ ...draft, steps, next, source, version: 1 });
      return { id, version: 1 };
    }
  }

  control(
    action: "run" | "pause" | "resume" | "delete",
    expected: Revision,
    now: number,
  ) {
    const flow = this.flows.current(expected);
    if (
      (action === "run" || action === "resume") &&
      flow.steps.some((step) => !step.agentId)
    )
      throw new Error("Unassigned workflow step");
    if (action === "run") {
      if (this.runs.busy(flow.id)) throw new Error("Already running");
      this.enqueue(flow, now, "manual");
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
    return run;
  }

  private enqueue(flow: Workflow, now: number, trigger: Run["trigger"]) {
    this.runs.add({
      flowId: flow.id,
      started: now,
      trigger,
      status: "queued",
      index: 0,
      chats: [],
      summary: "",
    });
  }

  schedule(now: number) {
    const due = this.flows.due(now);
    for (const flow of due) {
      if (!this.runs.busy(flow.id)) this.enqueue(flow, now, "schedule");
      this.flows.save({ ...flow, next: nextDue(flow, now) });
    }
    return due.length > 0;
  }

  claim(job: WorkflowJob, chat: ThreadAddress) {
    const run = this.runs.get(job.run.id);
    if (run.status !== "queued" || run.index !== job.run.index)
      throw new Error("Stale workflow");
    this.runs.save({
      ...run,
      chats: [...run.chats, chat],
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
    if (done) this.onComplete();
  }
}
