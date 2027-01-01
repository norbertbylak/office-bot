import {
  chatLimits,
  retryMode,
  type Turn,
  type SendRequest,
  type WorkStep,
} from "#shared/chat/conversation";
import { defaultProvider, type Provider } from "#shared/chat/providers";
import type { Agent } from "#shared/office/team";
import { chatTopic, type NotifyWorkspace } from "#shared/workspace/bridge";
import { randomUUID } from "node:crypto";
import type { ChatAddress, ThreadAddress } from "#shared/workspace/locations";
import { AccessRequests } from "./access-requests";
import type { RunWorkspace } from "../workspace/agent-workspace";
import type { WorkspaceStore } from "../db/workspace-store";
import { DuplicateAgentName } from "#shared/office/team";
import { answerFormats } from "../providers/answer";
import { providerFor } from "../providers";
import { ProviderFailure, type ChatProvider } from "../providers/contract";
import type { Job } from "../work/job";
import { snapshot } from "../review/snapshot";
import { ticketCheckout } from "../workspace/ticket-worktree";
import { compare } from "../review/compare";
import { consultAgent, resolveOfficeTool } from "./office-tools";
import { ReplyPreview } from "./reply-preview";
import { TurnClock } from "./turn-clock";
import { LinkedTicket, TicketConflict } from "../work/tickets/ticket-changes";
import { namedProject } from "../tools/projects";
import { ToolExecutor } from "../tools/executor";
import { createExchange } from "./provider-exchange";
import {
  officeTools,
  terminal,
  supportsToolLoop,
  type OfficeTool,
} from "../tools/registry";
import type { Directory } from "#shared/workspace/directory";
import { materialSources } from "../db/ticket-files";
import { importFiles } from "../workspace/chat-files";
import { prepareTurn } from "./context";
import { InvalidPlan } from "../work/tickets/dependencies";
import { repairPlan } from "./repair-plan";

// Enforce the device grant before intermediate writes and manager delegation.
const mobileTools = new Set<string>([
  "ask_agent",
  "search_tickets",
  "read_tickets",
  "attach_files",
  "comment_ticket",
  "plan_ticket",
  "update_tickets",
  "control_ticket",
  "search_guidance",
  "search_memory",
  "list_shared",
  "read_shared",
  "read_agent",
  "search_history",
  "read_chat",
  "read_review",
] satisfies OfficeTool["name"][]);

interface ActiveTurn {
  mobile?: { canManage: () => boolean };
  request: SendRequest;
  agent: Agent;
  workspace: RunWorkspace;
  selectedProject?: string;
  previousCalls?: number;
  retry?: Pick<Turn, "status" | "review"> | undefined;
  controller: AbortController;
  job: Job | undefined;
  preview: ReplyPreview;
}

function failureStatus(error: unknown, saving: boolean) {
  if (error instanceof TicketConflict) return "ticketConflict";
  if (error instanceof LinkedTicket) return "ticketLinked";
  if (error instanceof DuplicateAgentName) return "duplicateName";
  if (error instanceof ProviderFailure) return error.status;
  return saving ? "resultRejected" : "failed";
}

function validateMessage(request: SendRequest) {
  if (
    typeof request.text !== "string" ||
    (!request.text.trim() &&
      !request.fileIds?.length &&
      !request.ticketIds?.length) ||
    request.text.length > chatLimits.message ||
    typeof request.id !== "string" ||
    !/^[\w-]{1,80}$/.test(request.id)
  )
    throw new Error("Invalid message");
}

export class ChatService {
  readonly requests: AccessRequests;
  private readonly running = new Map<string, ActiveTurn>();

  constructor(
    readonly store: WorkspaceStore,
    readonly dataDir: string,
    private readonly changed: NotifyWorkspace,
    private readonly resolveProvider: (
      provider: Provider,
    ) => Pick<ChatProvider, "sendMessage"> = providerFor,
    private readonly directory?: () => Directory,
  ) {
    this.requests = new AccessRequests(store.access, changed);
  }

  get hasActiveRuns() {
    return (
      this.running.size > 0 || this.store.work.workflowService.hasActiveSteps
    );
  }

  private workspace(request: SendRequest, job?: Job) {
    return this.store.access.workspace(
      this.dataDir,
      request,
      job?.kind === "consultation" || job?.kind === "report",
    );
  }

  retryMessage(
    address: ThreadAddress,
    turnId: string,
    confirmed: boolean,
    mobile?: ActiveTurn["mobile"],
  ) {
    const turn = this.store.chat(address, address.thread).turns.at(-1);
    if (!turn || turn.id !== turnId || turn.project !== address.project)
      throw new Error("Stale retry");
    const mode = retryMode(turn);
    if (!mode || (mode === "confirm" && confirmed !== true))
      throw new Error("Cannot retry message");
    this.sendMessage(
      {
        ...address,
        id: randomUUID(),
        text: turn.text,
        mentions: turn.mentions,
        fileIds: turn.files.map((file) => file.id),
        ticketIds: turn.ticketIds ?? [],
      },
      undefined,
      { status: turn.status, ...(turn.review && { review: turn.review }) },
      mobile,
    );
  }

  sendMessage(
    request: SendRequest,
    job?: Job,
    retry?: ActiveTurn["retry"],
    mobile?: { digest?: string; canManage: () => boolean },
  ) {
    validateMessage(request);
    const agent = this.store.access.agent(request.agentId);
    const workspace = this.workspace(request, job);
    if (
      !this.store.start(
        request,
        agent.provider ?? defaultProvider,
        job,
        mobile?.digest,
      )
    )
      return;
    const turn = {
      request: { ...request },
      ...(mobile && { mobile }),
      retry,
      agent,
      job,
      workspace,
      controller: new AbortController(),
      preview: new ReplyPreview((reply) => {
        if (this.store.conversations.updateReply(request.id, reply))
          this.changed(chatTopic(request.agentId));
      }),
    };
    this.running.set(request.id, turn);
    this.changed(chatTopic(request.agentId), "activity", "history");
    if (job) this.changed("board", "progress");
    void this.execute(turn);
  }

  private useProject(turn: ActiveTurn, name: string) {
    const { request, job } = turn;
    const project = namedProject(this.store.locations(), name);
    if (
      !project ||
      project === request.project ||
      !this.store.access.canUse({ ...request, project })
    )
      throw new ProviderFailure("denied");
    const next = { ...request, project };
    const workspace = this.workspace(next, job);
    if (turn.workspace.readOnly && !workspace.readOnly)
      throw new ProviderFailure("denied");
    this.store.useProject(next, job);
    request.project = project;
    turn.workspace = workspace;
    turn.selectedProject = name;
    this.recordActivity(request, { kind: "read", detail: name });
    this.changed("board", "history");
  }

  private async execute(turn: ActiveTurn) {
    const { request, controller, job } = turn;
    const clock = new TurnClock(controller.signal, (ms) =>
      this.store.conversations.excludeWaitingTime(request.id, ms),
    );
    let saving = false;
    try {
      if (job?.kind === "ticket" && job.ticket.materialsForThread) {
        const sources = materialSources(this.store.db, job.ticket, request);
        await importFiles(this.dataDir, sources, (attachments) => {
          clock.signal.throwIfAborted();
          this.store.attachMaterials(request, job, attachments);
          request.fileIds = attachments.map((file) => file.id);
        });
        this.changed(chatTopic(request.agentId));
      }
      let response = await this.runWithReview(turn, clock);
      if (response.result.tool?.name === "use_project") {
        clock.signal.throwIfAborted();
        this.useProject(turn, response.result.tool.project);
        response = await this.runWithReview(turn, clock);
      }
      const { result, selection } = response;
      clock.signal.throwIfAborted();
      const { answer, ...actions } =
        job && !result.tool
          ? { answer: result, actorId: request.agentId }
          : await resolveOfficeTool(result, {
              selection,
              ...this.toolContext(turn, clock),
            });
      clock.signal.throwIfAborted();
      saving = true;
      try {
        this.store.finish(request, "complete", answer, job, actions);
      } catch (error) {
        if (!(error instanceof InvalidPlan) || !answer.tickets?.length)
          throw error;
        turn.preview.update("");
        const tickets = await repairPlan(
          answer.tickets,
          error,
          this.dataDir,
          turn.agent,
          this.resolveProvider(turn.agent.provider ?? defaultProvider),
          clock,
          (step) => this.recordActivity(request, step),
        );
        clock.signal.throwIfAborted();
        this.store.access.require(request);
        this.store.finish(
          request,
          "complete",
          { ...answer, tickets },
          job,
          actions,
        );
      }
      if (answer.tool?.name === "create_agents") this.changed("team");
    } catch (error) {
      const status = controller.signal.aborted
        ? "stopped"
        : clock.signal.aborted
          ? "timeout"
          : failureStatus(error, saving);
      const keepText =
        status === "stopped" ||
        status === "interrupted" ||
        status === "timeout" ||
        status === "failed" ||
        status === "connectionLost" ||
        status === "networkError";
      this.store.finish(
        request,
        status,
        { reply: keepText ? turn.preview.text : "" },
        job,
      );
    } finally {
      turn.preview.close();
      clock.close();
      this.running.delete(request.id);
      this.changed(
        chatTopic(request.agentId),
        "history",
        "activity",
        "board",
        "memory",
        "files",
        "progress",
      );
    }
  }

  private async prepareCheckout(
    { request, job, workspace }: ActiveTurn,
    signal: AbortSignal,
  ) {
    const records = this.store.work.tickets;
    const ticket =
      job && "ticket" in job
        ? job.ticket
        : records.forWorkerThread(request.thread, request.project);
    if (!ticket) return;
    const existing = ticket.worktreeProject === request.project;
    const create = job?.kind === "ticket" && !workspace.readOnly && !existing;
    if (!existing && !create) return;
    const tree = await ticketCheckout(
      this.dataDir,
      request.project,
      ticket.id,
      create,
      signal,
    );
    signal.throwIfAborted();
    if (!tree) {
      if (existing) throw new Error("Missing ticket worktree");
      return;
    }
    if (!existing) {
      if (!job || !this.store.work.canApply(job, request))
        throw new TicketConflict();
      records.save({
        ...records.get(ticket.id),
        worktreeProject: request.project,
      });
      this.changed("board");
    }
    if (job?.kind === "ticket")
      records.bindWorkerThread(request.thread, request.project, ticket.id);
    workspace.directory = tree.directory;
    workspace.worktree = tree;
  }

  private async runWithReview(turn: ActiveTurn, clock: TurnClock) {
    const { signal } = clock;
    const { workspace, request } = turn;
    if (this.store.locations().projects.includes(request.project))
      await this.prepareCheckout(turn, signal);
    if (workspace.consultation || workspace.readOnly)
      return this.ask(turn, clock);
    const before = await snapshot(workspace.directory, { signal }).catch(
      () => undefined,
    );
    signal.throwIfAborted();
    try {
      return await this.ask(turn, clock);
    } finally {
      // A stopped or failed CLI may have already written files. A review
      // failure must not discard the answer or trigger a second execution.
      try {
        const review = before
          ? compare(
              before,
              await snapshot(workspace.directory, { previous: before }),
            )
          : { files: [], partial: true };
        this.store.conversations.saveReview(request.id, review);
      } catch {
        console.warn("Could not save workspace review", request.id);
      }
    }
  }

  private recordActivity(request: SendRequest, step: WorkStep) {
    const recorded = this.store.conversations.activity(request.id, {
      ...step,
      detail: step.detail.slice(0, 2000),
    });
    if (recorded) this.changed(chatTopic(request.agentId), "activity");
  }

  private toolContext(
    { request, preview, workspace }: ActiveTurn,
    clock: TurnClock,
  ) {
    return {
      store: this.store,
      requests: this.requests,
      checkout: workspace.worktree,
      dataDir: this.dataDir,
      request,
      clock,
      resolveProvider: this.resolveProvider,
      onReply: preview.update,
      activity: (step: WorkStep) => this.recordActivity(request, step),
    };
  }

  private async ask(turn: ActiveTurn, clock: TurnClock) {
    const { request, workspace, agent, job, preview, selectedProject } = turn;
    const { signal, progress } = clock;
    const provider = agent.provider ?? defaultProvider;
    const adapter = this.resolveProvider(provider);
    const context = prepareTurn(this.store, this.dataDir, agent, request, job);
    const tools = this.toolContext(turn, clock);
    const { activity } = tools;
    const executor = new ToolExecutor(
      {
        store: this.store,
        request,
        job,
        dataDir: this.dataDir,
        signal,
        activity,
        changed: this.changed,
        consult: (tool) => consultAgent(tool, tools),
        selection: context.selection,
        flows: context.flows,
        statuses: context.statuses,
        change: (command) => {
          signal.throwIfAborted();
          if (this.store.access.require(request) !== "write")
            throw new ProviderFailure("denied");
          if (job && !this.store.work.canApply(job, request))
            throw new TicketConflict();
          const thread = this.store.work.change(
            command,
            Date.now(),
            request.agentId,
          );
          if (thread) this.stopJob(thread);
          this.changed("board");
        },
        confirm: async (confirmation, question) => {
          const choice = await clock.waitForUser(
            this.requests.ask(
              request,
              {
                operation: "officeAction",
                confirmation,
                question,
                targetId: request.agentId,
                turnId: request.id,
                temporary: true,
              },
              signal,
            ),
          );
          signal.throwIfAborted();
          if (choice !== "once")
            throw new ProviderFailure("operationCancelled");
          if (this.store.access.require(request) !== "write")
            throw new ProviderFailure("denied");
        },
      },
      this.directory,
      turn.previousCalls,
    );
    if (selectedProject)
      executor.results.push({
        tool: "use_project",
        operation: "use project",
        result: { current: selectedProject },
      });
    const send = createExchange(
      adapter,
      {
        workspace: { ...workspace, readableFiles: context.readableFiles },
        images: context.images,
        response: answerFormats[context.mode],
        signal,
        onReply: (reply) => {
          if (!signal.aborted) preview.update(reply);
        },
        progress,
        model: agent.model,
        bind: (id) =>
          this.store.conversations.bindSession(request.thread, provider, id),
        activity,
        approve: async (operation, question, stop) => {
          if (
            workspace.automatic !== false ||
            workspace.readOnly ||
            workspace.consultation
          )
            return false;
          const decision = await clock.waitForUser(
            this.requests.ask(
              request,
              {
                operation,
                question,
                targetId: agent.id,
                turnId: request.id,
                temporary: true,
              },
              AbortSignal.any([signal, stop]),
            ),
          );
          return (
            decision === "once" &&
            !stop.aborted &&
            !signal.aborted &&
            this.running.get(request.id) === turn &&
            this.store.access.require(request) === "write" &&
            (!job || this.store.work.isCurrent(job, request))
          );
        },
      },
      () => this.store.conversations.session(request.thread, provider),
      (after) =>
        context.prompt(
          workspace,
          after,
          executor.results.length ? executor.results : undefined,
          turn.retry,
        ),
    );

    let result = await send();
    while (result.tool) {
      if (
        turn.mobile &&
        !mobileTools.has(result.tool.name) &&
        !turn.mobile.canManage()
      )
        throw new ProviderFailure("denied");
      signal.throwIfAborted();
      this.store.access.require(request);
      const mode = context.mode;
      if (
        !supportsToolLoop(mode) ||
        result.workflow ||
        result.tickets?.length ||
        result.approvalTitle
      )
        throw new ProviderFailure("operationFailed");
      const tool = officeTools[mode].parse(result.tool)!;
      const correction = executor.reportInputError(tool);
      if (correction || (!terminal(tool) && tool.name !== "desktop")) {
        const progressText = result.reply.trim();
        if (progressText) activity({ kind: "comment", detail: progressText });
        preview.clear();
      }
      if (tool.name === "use_project") {
        if (!executor.canSwitchProject || result.question || result.handoffTo)
          throw new ProviderFailure("operationFailed");
        turn.previousCalls = executor.results.length;
        break;
      }
      if (correction) {
        result = await send(executor.results.at(-1), executor.remaining);
        continue;
      }
      if (terminal(tool)) break;
      try {
        await executor.execute(tool);
      } catch (error) {
        if (
          error instanceof ProviderFailure ||
          error instanceof TicketConflict ||
          error instanceof DuplicateAgentName
        )
          throw error;
        activity({ kind: "toolError", detail: tool.name.replaceAll("_", " ") });
        throw new ProviderFailure("operationFailed");
      }
      signal.throwIfAborted();
      if (tool.name === "desktop") {
        result = { reply: result.reply };
        break;
      }
      result = await send(executor.results.at(-1), executor.remaining);
    }
    if (executor.results.some((r) => r.tool === "edit_memory"))
      result = { ...result, memories: [] };
    if (result.workflow && this.store.access.require(request) !== "write")
      throw new ProviderFailure("denied");
    if (turn.mobile && result.workflow && !turn.mobile.canManage())
      throw new ProviderFailure("denied");
    return { result, selection: context.selection };
  }

  stop(address: ChatAddress, id: string) {
    const turn = this.running.get(id);
    if (
      turn?.request.project === address.project &&
      (!address.thread || address.thread === turn.request.thread) &&
      turn.request.agentId === address.agentId
    )
      turn.controller.abort();
  }

  stopJob(thread: string) {
    for (const turn of this.running.values()) {
      if (turn.job && turn.request.thread === thread) turn.controller.abort();
    }
  }

  shutdown() {
    for (const turn of this.running.values()) turn.controller.abort();
  }
}
