import type { Session, Operation } from "./session";
import { canUseFlow, projectLabel, stepLocation } from "./projects";
import { isActive, type Workflow } from "#shared/work/workflows";

type WorkflowTool = Operation<
  "read_workflow" | "control_workflow" | "edit_workflow"
>;

function describe(flow: Workflow) {
  const { id, name, schedule, minutes, time, next, steps } = flow;
  return {
    id,
    name,
    schedule,
    minutes,
    time,
    next,
    needsReview: flow.needsReview,
    steps: steps.map((step) => ({
      ...step,
      project: projectLabel(step.project, step.agentId),
    })),
  };
}

export class WorkflowTools {
  private readonly active = new Map<number, number>();

  async execute(tool: WorkflowTool, session: Session) {
    const { store, request, change, flows, confirm } = session;
    const { work } = store;
    const current = flows.find((f) => f.id === tool.id);
    if (!current) throw new Error("Unknown workflow");
    const flow = work.flows.current(current);
    const locations = store.locations();
    if (
      !canUseFlow(
        flow,
        locations,
        request.agentId,
        tool.name !== "read_workflow",
      )
    )
      throw new Error("Unavailable workflow");

    if (tool.name === "read_workflow") {
      const runs = work.runs
        .recent()
        .filter((run) => run.flowId === flow.id)
        .map((run) => {
          if (isActive(run)) this.active.set(run.id, flow.id);
          const {
            id: runId,
            status,
            trigger,
            started,
            index,
            summary,
            ticketId,
          } = run;
          // A historical run may reference projects no longer present in the edited flow.
          const visible = canUseFlow(
            { steps: [...run.chats, ...(run.scriptSources ?? [])] },
            locations,
            request.agentId,
          );
          return {
            runId,
            status,
            trigger,
            started,
            index,
            ticketId,
            summary: visible ? summary : undefined,
          };
        });
      return { ...describe(flow), runs };
    }
    if (tool.name === "edit_workflow") {
      const steps =
        tool.steps?.map((step) => ({
          ...step,
          project: stepLocation(locations, request, step.agentId, step.project),
        })) ?? flow.steps;
      change({
        type: "workflow",
        current,
        draft: {
          name: tool.title ?? flow.name,
          schedule: tool.schedule ?? flow.schedule,
          minutes: tool.minutes ?? flow.minutes,
          time: tool.time ?? flow.time,
          steps,
        },
        enabled: flow.next !== null,
      });
    } else if (tool.action === "cancel") {
      if (
        !tool.runId ||
        this.active.get(tool.runId) !== flow.id ||
        work.runs.get(tool.runId).flowId !== flow.id
      )
        throw new Error("Check active run first");
      change({ type: "cancel", runId: tool.runId });
      return { stopped: tool.runId };
    } else {
      if (tool.action === "delete") {
        await confirm("removeFlow", flow.name + " · #" + flow.id);
        if (!canUseFlow(flow, store.locations(), request.agentId, true))
          throw new Error("Access changed");
      }
      if (tool.action === "resume" && flow.schedule === "manual")
        throw new Error("Manual schedule");
      change({
        type: tool.action,
        current,
        ...(tool.input && { input: tool.input }),
      });
      if (tool.action === "delete") return { deleted: flow.name };
    }
    const saved = work.flows.get(flow.id);
    flows[flows.indexOf(current)] = saved;
    const run = work.runs.active().find((item) => item.flowId === flow.id);
    return { saved: describe(saved), activeRun: run?.id };
  }
}
