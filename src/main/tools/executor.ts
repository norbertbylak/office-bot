import { remainingDependencies } from "#shared/work/dependencies";
import { selectTickets, TicketConflict } from "../work/tickets/ticket-changes";
import { prices, rewards } from "#shared/office/progress";
import type { Directory } from "#shared/workspace/directory";
import { ProviderFailure } from "../providers/contract";
import { KnowledgeTools } from "./knowledge";
import { TeamTools } from "./team";
import { inputIssue } from "./input-limits";
import { ticketTool } from "./tickets";
import { WorkflowTools } from "./workflows";
import { policy, type Terminal, type OfficeTool } from "./registry";
import type { Session } from "./session";

type Action = Exclude<OfficeTool, Terminal | { name: "use_project" }>;

const maxCalls = 8;
export interface ToolResult {
  tool: OfficeTool["name"];
  operation: string;
  result: unknown;
}

// One executor per turn. References and receipts never travel between conversations.
export class ToolExecutor {
  private readonly workflows = new WorkflowTools();
  private readonly knowledge = new KnowledgeTools();
  private readonly team: TeamTools;
  private readonly executed = new Set<string>();
  readonly results: ToolResult[] = [];

  get remaining() {
    return maxCalls - this.previousCalls - this.results.length;
  }

  get canSwitchProject() {
    return (
      this.remaining > 0 &&
      this.results.every(
        ({ tool }) => policy[tool] === "read" && tool !== "ask_agent",
      )
    );
  }

  constructor(
    private readonly session: Session,
    private readonly directory?: () => Directory,
    private readonly previousCalls = 0,
  ) {
    this.team = new TeamTools(session.store.office().assignments);
  }

  private blockedUpdate(tool: OfficeTool) {
    if (tool.name !== "update_tickets" || !Array.isArray(tool.changes)) return;
    const { store, selection, request } = this.session;
    if (store.access.require(request) !== "write") return;
    const tickets = selectTickets(
      selection,
      tool.changes.map((edit) => edit.key),
    );
    const records = store.work.tickets;
    const completed = new Set<number>();
    for (const [index, edit] of tool.changes.entries()) {
      const ticket = tickets[index]!;
      if (records.find(ticket.id)?.version !== ticket.version)
        throw new TicketConflict();
      if (edit.status !== "done") continue;
      // The transaction applies updates in order, so earlier completions count.
      const missing = remainingDependencies(ticket.dependsOn, (id) =>
        records.find(id),
      ).filter((id) => !completed.has(id));
      if (missing.length)
        return {
          code: "unfinished_dependencies",
          ticket: edit.key,
          waitingFor: missing.map((id) => "TASK-" + id),
          applied: false,
        };
      completed.add(ticket.id);
    }
    return undefined;
  }

  // Invalid requests consume the same budget as successful tool calls.
  reportInputError(tool: OfficeTool) {
    const error = inputIssue(tool) ?? this.blockedUpdate(tool);
    if (!error) return false;
    if (this.remaining <= 0) throw new ProviderFailure("operationFailed");
    const operation = tool.name.replaceAll("_", " ");
    this.results.push({ tool: tool.name, operation, result: { error } });
    this.session.activity({
      kind: "toolError",
      detail:
        "waitingFor" in error
          ? error.ticket + " ← " + error.waitingFor.join(", ")
          : `${operation} · ${error.field} (${error.actual}/${error.limit})`,
    });
    return true;
  }

  async execute(tool: Action) {
    const { signal, store, request, activity } = this.session;
    signal.throwIfAborted();
    const write = policy[tool.name] === "write";
    const signature = JSON.stringify(tool);
    if (this.remaining <= 0 || (write && this.executed.has(signature)))
      throw new ProviderFailure("operationFailed");
    this.executed.add(signature);
    if (write && store.access.require(request) !== "write")
      throw new ProviderFailure("denied");
    const result = await this.dispatch(tool);
    if (tool.name === "desktop") return;
    const label =
      "action" in tool ? tool.action : tool.name.replaceAll("_", " ");
    const flowId =
      tool.name === "control_workflow" || tool.name === "edit_workflow"
        ? tool.id
        : undefined;
    const flow = this.session.flows.find((item) => item.id === flowId);
    if (tool.name !== "ask_agent")
      activity({
        kind: !write
          ? "search"
          : tool.name === "set_workflow_state"
            ? "tool"
            : "saved",
        detail: flow ? flow.name + " · " + label : label,
        ...(flowId && { flowId }),
      });
    this.results.push({ tool: tool.name, operation: label, result });
  }

  private async dispatch(tool: Action) {
    const session = this.session;
    const { activity, store, confirm, changed } = session;
    switch (tool.name) {
      case "ask_agent":
        return session.consult(tool);
      case "set_workflow_state": {
        const { job, request } = session;
        if (job?.kind !== "workflow" || !store.work.canApply(job, request))
          throw new ProviderFailure("denied");
        return store.work.workflowService.stageState(job, tool.key, tool.value);
      }
      case "read_workflow":
      case "edit_workflow":
      case "control_workflow":
        return this.workflows.execute(tool, session);
      case "read_tickets":
      case "search_tickets":
      case "plan_ticket":
      case "attach_files":
      case "comment_ticket":
      case "control_ticket":
      case "set_statuses":
        return ticketTool(tool, session);
      case "read_agent":
      case "edit_agent":
      case "select_model":
      case "permissions":
      case "provider_info":
        return this.team.execute(tool, session);
      case "search_guidance":
      case "search_memory":
      case "edit_memory":
      case "search_history":
      case "read_chat":
      case "read_review":
      case "list_shared":
      case "read_shared":
        return this.knowledge.execute(tool, session);
      case "progress":
        return { ...store.progress.read(), prices, rewards };
      case "decorate":
        if (tool.action === "buy")
          await confirm(
            "purchase",
            tool.item + " · −" + prices[tool.item] + " ★",
          );
        store.progress.change({ type: tool.action, item: tool.item });
        changed("progress");
        return store.progress.read();
      case "workspaces": {
        const directory = this.directory?.();
        return {
          current: directory?.current.name,
          names: directory?.entries.map((item) => item.name),
        };
      }
      case "desktop": {
        const { action, target, value, project } = tool;
        if (
          [target, value, project].some(
            (input) => input.length > 256 || /[\r\n]/.test(input),
          )
        )
          throw new Error("Invalid action");
        activity({
          kind: "tool",
          detail: action,
          desktopAction: { action, target, value, project },
        });
        return;
      }
      default:
        throw new Error("Unexpected terminal action");
    }
  }
}
