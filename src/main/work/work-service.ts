import type { ProjectAccessService } from "../workspace/project-access";
import type { DatabaseSync } from "node:sqlite";
import type { RunStatus, SendRequest } from "#shared/chat/conversation";

import type { WorkAnswer, WorkBoard, WorkCommand } from "#shared/work/board";
import { isLocalStep } from "#shared/work/workflows";
import { answerQuestion } from "#shared/work/decision";
import type { Revision } from "#shared/work/revision";
import {
  ticketLimits,
  pendingQuestion,
  type TicketReply,
} from "#shared/work/tickets";
import type { ThreadAddress } from "#shared/workspace/locations";
import { answerKey } from "#shared/workspace/drafts";
import { fileKey, saveDraft } from "../db/drafts";
import {
  commitTicketFiles,
  insertTicketFiles,
  moveDraftFiles,
} from "../db/ticket-files";
import { transaction } from "../db/database";
import { stepTitle, workflowJob, type Job } from "./job";
import { displayTickets } from "#shared/work/dependencies";
import {
  TicketConflict,
  LinkedTicket,
  type CompletionEdit,
  type TicketChanges,
} from "./tickets/ticket-changes";
import { TicketExecution } from "./tickets/ticket-execution";
import { TicketService } from "./tickets/ticket-service";
import { validateReply } from "./validation";
import { WorkflowService } from "./workflows/workflow-service";

export interface CommandContext {
  device: string;
  receipt: { id: string; digest: string };
  files?: { name: string; content: Buffer }[];
  question?: number;
}

// Coordinates operations that span tickets, workflow runs and conversations.
// claim and finish participate in the transaction owned by the chat turn.
export class WorkService {
  private readonly ticketService;
  private readonly execution;
  readonly workflowService;
  readonly tickets;
  readonly flows;
  readonly runs;

  constructor(
    private readonly db: DatabaseSync,
    access: ProjectAccessService,
    onWorkflowComplete: () => void,
  ) {
    this.ticketService = new TicketService(db, access);
    this.execution = new TicketExecution(this.ticketService, access);
    this.workflowService = new WorkflowService(db, access, onWorkflowComplete);
    this.tickets = this.ticketService.tickets;
    this.flows = this.workflowService.flows;
    this.runs = this.workflowService.runs;
    transaction(db, () => {
      this.execution.recover();
      this.workflowService.recover();
    });
  }

  statuses() {
    return this.ticketService.statuses();
  }

  applyTicketChanges(request: SendRequest, changes: TicketChanges, job?: Job) {
    try {
      return this.ticketService.applyChanges(
        request,
        changes,
        job?.kind === "ticket" ? job.ticket.id : undefined,
      );
    } catch (error) {
      if (error instanceof LinkedTicket) throw error;
      throw new TicketConflict("Ticket changes rejected", { cause: error });
    }
  }

  attached(ids: number[]) {
    return this.ticketService.attached(ids);
  }

  board(): WorkBoard {
    return {
      goals: this.tickets.goals(),
      tickets: displayTickets(this.tickets.list()).map((ticket) => {
        if (ticket.status !== "blocked" || ticket.approval) return ticket;
        const recovery = this.ticketService.recovery(ticket);
        return recovery ? { ...ticket, recovery } : ticket;
      }),
      statuses: this.statuses(),
      workflows: this.flows.list(),
      runs: this.runs.recent(),
    };
  }

  // Return a conversation to interrupt only after its cancellation commits.
  change(
    command: WorkCommand,
    now = Date.now(),
    authorId: string | null = null,
    context?: CommandContext,
  ): string | undefined {
    return transaction(this.db, () => {
      const receipt = context?.receipt;
      if (receipt) {
        const previous = this.db
          .prepare("SELECT digest FROM accepted_commands WHERE id=?")
          .get(receipt.id);
        if (previous) {
          if (previous.digest !== receipt.digest) throw new TicketConflict();
          return;
        }
        this.db
          .prepare("INSERT INTO accepted_commands VALUES(?,?)")
          .run(receipt.id, receipt.digest);
      }
      // Inline mobile files commit with the operation receipt, including after a lost reply.
      switch (command.type) {
        case "statuses":
          this.ticketService.setStatuses(command.previous, command.statuses);
          break;
        case "ticket": {
          const id = this.ticketService.save(command, undefined, authorId);
          if (
            command.uploads ||
            command.removedFiles?.length ||
            context?.files?.length
          ) {
            const removed = new Set(command.removedFiles);
            const ticket = this.tickets.get(id);
            for (const file of removed) {
              if (!ticket.files?.some((item) => item.id === file))
                throw new Error("Unknown ticket attachment");
              if (
                !this.db
                  .prepare("DELETE FROM ticket_files WHERE ticket=? AND id=?")
                  .run(id, file).changes
              )
                throw new Error("Missing ticket file");
            }
            const files = command.uploads
              ? commitTicketFiles(
                  this.db,
                  id,
                  command.current,
                  command.uploads,
                  context?.device,
                )
              : insertTicketFiles(this.db, id, context?.files ?? []);
            this.tickets.save({
              ...ticket,
              files: [
                ...(ticket.files ?? []).filter((file) => !removed.has(file.id)),
                ...files,
              ],
            });
          }
          break;
        }
        case "comment":
          this.ticketService.comment(command, authorId);
          break;
        case "deleteTicket":
          this.ticketService.remove([command]);
          break;
        case "pauseTicket":
          return this.execution.pause(command.current);
        case "takeQuestion":
          return this.ticketService.takeQuestion(command.current);
        case "answerTicket":
          if (authorId !== null) throw new Error("Only the user can answer");
          this.answer(
            command.current,
            command.reply,
            command.uploadIds,
            context,
          );
          break;
        case "resumeTicket":
          this.execution.resume(command.current);
          break;
        case "retryReport":
          this.execution.retryReport(command.current);
          break;
        case "retryRevision":
          this.ticketService.retryRevision(command.current);
          break;
        case "queue":
          this.ticketService.queue(command.tickets);
          break;
        case "workflow":
          this.workflowService.save(command, now, undefined, authorId !== null);
          break;
        case "cancel":
          return this.cancel(command.runId);
        case "run":
        case "pause":
        case "resume":
        case "delete":
          this.workflowService.control(
            command.type,
            command.current,
            now,
            command.input,
          );
          break;
        default:
          throw new Error("Unknown command");
      }
      return undefined;
    });
  }

  private answer(
    expected: Revision,
    reply: TicketReply,
    uploadIds: number[] = [],
    context?: CommandContext,
  ) {
    const ticket = this.tickets.current(expected);
    const question = pendingQuestion(ticket);
    if (!question) throw new Error("No pending question");
    if (context?.question !== undefined && context.question !== question.id)
      throw new TicketConflict();
    if (
      context?.files &&
      (context.question !== question.id ||
        question.requestType !== "materials" ||
        ticket.chat?.agentId !== question.agentId)
    )
      throw new Error("Invalid material request");
    const key = fileKey(answerKey(ticket, question.id), context?.device);
    const files = uploadIds.length
      ? moveDraftFiles(this.db, ticket.id, key, uploadIds)
      : insertTicketFiles(this.db, ticket.id, context?.files ?? []);
    const change = answerQuestion(ticket, {
      ...validateReply(reply),
      ...(files.length && { files }),
    });
    if (files.length && !ticket.chat)
      throw new Error("Missing material recipient");
    saveDraft(this.db, key, null);
    const runId = ticket.approval?.runId;
    if (runId != null) {
      const run = this.runs.get(runId);
      if (run.status !== "waiting" || run.ticketId !== ticket.id)
        throw new Error("Workflow is no longer waiting");
      if (change.status === "blocked") this.workflowService.cancel(runId);
      if (change.status === "done") {
        const summary = question.text;
        this.workflowService.advance(
          { ...run, summary },
          this.flows.get(run.flowId),
        );
      }
    }
    this.tickets.update(ticket, {
      ...change,
      ...(files.length && { materialsForThread: ticket.chat!.thread }),
    });
  }

  private cancel(runId: number) {
    const run = this.workflowService.cancel(runId);
    if (run.status === "waiting" && run.ticketId) {
      const ticket = this.tickets.get(run.ticketId);
      if (!ticket.chat || ticket.approval?.runId !== run.id)
        throw new Error("Invalid approval");
      this.tickets.update(ticket, {
        status: "done",
        agentId: ticket.chat.agentId,
        approval: { runId: run.id, cancelled: true },
      });
      return ticket.chat.thread;
    }
    const step = this.flows.get(run.flowId).steps[run.index];
    return run.status === "working" && step && !isLocalStep(step)
      ? run.chats.at(-1)?.thread
      : undefined;
  }

  schedule(now: number) {
    return transaction(this.db, () => this.workflowService.schedule(now));
  }

  *queuedJobs(): Generator<Job> {
    for (const run of this.runs.active().reverse()) {
      if (run.status === "queued")
        yield workflowJob(run, this.flows.get(run.flowId));
    }
    yield* this.execution.queuedJobs();
  }

  claim(job: Job, chat: ThreadAddress) {
    if (job.agentId !== chat.agentId || job.project !== chat.project)
      throw new Error("Wrong job workspace");
    if ("ticket" in job) this.execution.claim(job, chat);
    else this.workflowService.claim(job, chat);
  }

  fail(job: Job, workspace = false) {
    transaction(this.db, () => {
      if ("ticket" in job) this.execution.fail(job, workspace);
      else this.workflowService.fail(job, workspace);
    });
  }

  canApply(job: Job, request: SendRequest) {
    return (
      (job.kind === "workflow" || job.kind === "ticket") &&
      this.isCurrent(job, request)
    );
  }

  isCurrent(job: Job, request: SendRequest) {
    if ("run" in job) {
      const run = this.runs.get(job.run.id);
      return (
        run.status === "working" &&
        run.index === job.run.index &&
        run.chats.at(-1)?.thread === request.thread
      );
    }
    if (job.kind !== "ticket" && job.kind !== "revision") return false;
    const ticket = this.tickets.get(job.ticket.id);
    return (
      ticket.version === job.ticket.version + 1 &&
      ticket.status === "running" &&
      ticket.chat?.thread === request.thread
    );
  }

  finish(
    request: SendRequest,
    job: Job | undefined,
    answer: WorkAnswer | null,
    reply: string,
    status: RunStatus,
    completion?: CompletionEdit,
  ) {
    if (!job) {
      if (!answer) return;
      if (answer.approvalTitle != null) {
        this.ticketService.requestApproval(
          request,
          answer.approvalTitle,
          reply,
        );
        return;
      }
      this.ticketService.propose(request, answer.tickets);
      if (answer.workflow) {
        const now = Date.now();
        const flow = this.workflowService.save(
          { draft: answer.workflow, enabled: answer.workflow.enabled === true },
          now,
          request,
        );
        if (answer.workflow.runNow && !this.flows.get(flow.id).needsReview)
          this.workflowService.control("run", flow, now);
      }
      return;
    }

    if ("ticket" in job) {
      this.execution.finish(request, job, answer, reply, status, completion);
      return;
    }

    const run = this.runs.get(job.run.id);
    if (run.status !== "working" || run.index !== job.run.index) return;
    const summary = reply.slice(0, ticketLimits.output);
    if (!answer || answer.outcome === "blocked") {
      this.runs.save({ ...run, summary, status: "failed" });
    } else if (job.kind === "approval") {
      const ticketId = this.ticketService.requestApproval(
        request,
        stepTitle(job),
        reply,
        run.id,
      );
      this.runs.save({ ...run, summary, ticketId, status: "waiting" });
    } else {
      this.ticketService.propose(request, answer.tickets);
      this.workflowService.advance({ ...run, summary }, job.flow);
    }
  }
}
