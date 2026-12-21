import { officeOwnerId } from "#shared/office/team";
import type { RunStatus, SendRequest } from "#shared/chat/conversation";
import type { WorkAnswer } from "#shared/work/board";
import {
  appendActivity,
  deliverMessage,
  resumeTicket,
  assignConsultation,
  resolveConsultation,
  handoffTicket,
} from "#shared/work/decision";
import type { Revision } from "#shared/work/revision";
import {
  ticketLimits,
  type FailureReason,
  type Ticket,
} from "#shared/work/tickets";
import {
  projectForPeer,
  type ThreadAddress,
} from "#shared/workspace/locations";
import type { ProjectAccessService } from "../../workspace/project-access";
import { ticketJob, reportJob, type TicketJob } from "../job";
import type { TicketService } from "./ticket-service";
import { completedInputs, inputChanged } from "./dependencies";
import { TicketConflict, type CompletionEdit } from "./ticket-changes";
import { ticketResult } from "./ticket-result";

// Queuing, claiming and settling a job share the same SQLite transaction
// boundaries as its conversation. Reports never change the worker's result.
export class TicketExecution {
  private readonly tickets;

  constructor(
    private readonly service: TicketService,
    private readonly access: ProjectAccessService,
  ) {
    this.tickets = service.tickets;
  }

  recover() {
    for (const ticket of this.tickets.reports("running"))
      this.tickets.update(ticket, {
        report: { state: "failed", reason: "interrupted" },
      });
    // In-flight CLI calls may have produced external changes. Never replay on boot.
    for (const ticket of this.tickets.inStages("running", "consulting")) {
      if (
        ticket.status === "consulting" &&
        ticket.questions?.at(-1)?.consultation?.thread
      )
        this.tickets.update(ticket, resolveConsultation(ticket, "unavailable"));
      if (ticket.status === "running")
        this.tickets.update(ticket, { status: "blocked" });
    }
  }

  private workerProject(
    ticket: Ticket,
    job: TicketJob,
    previous?: ThreadAddress,
  ) {
    if (ticket.worktreeProject) return ticket.worktreeProject;
    if (job.message) return previous?.project ?? ticket.project;
    // Until a checkout exists, the worker can change their default folder.
    if (!ticket.chat || job.recovery) return previous?.project;
    return undefined;
  }

  *queuedJobs(): Generator<TicketJob> {
    for (const ticket of this.tickets.inStages("consulting")) {
      if (!ticket.questions?.at(-1)?.consultation?.thread)
        yield ticketJob(ticket, this.access);
    }
    for (const ticket of this.tickets.inStages("todo")) {
      if (!ticket.agentId || ticket.agentId === officeOwnerId) continue;
      const inputs = completedInputs(this.tickets, ticket);
      if (!inputs) continue;
      const job = ticketJob(ticket, this.access);
      const recovery = this.service.recovery(ticket);
      if (recovery) job.recovery = recovery;
      if (job.kind === "ticket") {
        const previous = this.tickets.workerChat(ticket, job.agentId);
        if (previous) job.workerThread = previous.thread;
        job.project = this.workerProject(ticket, job, previous) ?? job.project;
      }
      yield { ...job, inputs };
    }
    for (const ticket of this.tickets.reports("queued"))
      yield reportJob(ticket);
  }

  pause(expected: Revision) {
    const ticket = this.tickets.current(expected);
    if (ticket.status !== "running" || !ticket.chat || ticket.approval)
      throw new Error("Ticket is not running");
    this.tickets.update(ticket, {
      status: "blocked",
      activity: appendActivity(ticket, {
        kind: "pause",
        authorId: null,
        text: "",
      }),
    });
    return ticket.chat.thread;
  }

  resume(expected: Revision) {
    const ticket = this.tickets.current(expected);
    const patch = resumeTicket(ticket);
    this.tickets.update(ticket, patch);
  }

  retryReport(expected: Revision) {
    const ticket = this.tickets.current(expected);
    if (
      ticket.status !== "done" ||
      ticket.report?.state !== "failed" ||
      !ticket.creatorId
    )
      throw new Error("Cannot retry report");
    this.tickets.update(ticket, { report: { state: "queued" } });
  }

  finish(
    request: SendRequest,
    job: TicketJob,
    answer: WorkAnswer | null,
    reply: string,
    status: RunStatus,
    completion?: CompletionEdit,
  ) {
    const ticket = this.tickets.find(job.ticket.id);
    // A paused job can finish after its ticket has been deleted.
    if (!ticket) return;
    if (job.kind === "report") {
      // A newer completion supersedes an in-flight report.
      if (
        ticket.version !== job.ticket.version ||
        ticket.report?.state !== "running"
      )
        return;
      if (answer && !ticket.followUpOf)
        this.service.propose(request, answer.tickets, job);
      this.tickets.save({
        ...ticket,
        report: answer
          ? { state: "sent", text: reply.slice(0, ticketLimits.output) }
          : {
              state: "failed",
              reason:
                status === "running" || status === "complete"
                  ? "failed"
                  : status,
            },
      });
      return;
    }
    const expected = job.kind === "consultation" ? "consulting" : "running";
    if (ticket.status !== expected || ticket.version !== job.ticket.version + 1)
      return;
    if (job.kind !== "ticket" || !answer) {
      this.tickets.update(ticket, ticketResult(ticket, answer, reply));
      return;
    }
    const result = this.workerResult(
      ticket,
      request,
      job,
      answer,
      reply,
      completion,
    );
    if (result.status === "done")
      this.service.propose(request, answer.tickets, job);
    if (!result.blockReason) result.messageAt = null;
    const queued = result.activity?.find((entry) => entry.kind === "queued");
    // A worker handoff already owns the next turn. Keep the message queued
    // until the receiving worker finishes.
    const workerHandoff =
      answer.handoffTo && answer.handoffTo !== officeOwnerId;
    if (queued?.toId && result.status !== "blocked" && !workerHandoff) {
      const project = projectForPeer(
        {
          agentId: request.agentId,
          project: ticket.project ?? request.project,
        },
        queued.toId,
      );
      Object.assign(
        result,
        deliverMessage({ ...ticket, ...result }, queued, project),
      );
    }
    this.tickets.update(ticket, result);
  }

  private workerResult(
    ticket: Ticket,
    request: SendRequest,
    job: TicketJob,
    answer: WorkAnswer,
    reply: string,
    completion?: CompletionEdit,
  ): Partial<Ticket> {
    if (
      (answer.outcome === "handoff") !== Boolean(answer.handoffTo) ||
      (answer.question && answer.handoffTo) ||
      (answer.askAgentId && !answer.question)
    )
      throw new Error("Conflicting ticket actions");

    const stale = job.inputs?.some((input) =>
      inputChanged(input, this.tickets.get(input.id)),
    );
    if (stale && completion) throw new TicketConflict();
    if (stale)
      return {
        status: "blocked",
        blockReason: "inputs",
        note: reply.slice(0, 2000),
      };

    if (answer.handoffTo) {
      if (answer.tickets?.length) throw new Error("Invalid handoff");
      const agentId = answer.handoffTo;
      const note = reply.trim();
      if (agentId === officeOwnerId)
        return handoffTicket(ticket, agentId, ticket.project, note);
      if (this.access.require(request) !== "write")
        throw new Error("Invalid handoff");
      const project = projectForPeer(
        { ...request, project: ticket.project ?? request.project },
        agentId,
      );
      const allowed =
        this.access.canUse({ agentId, project }) &&
        this.access.canUse({
          agentId,
          project: projectForPeer(request, agentId),
        });
      return handoffTicket(ticket, agentId, allowed ? project : null, note);
    }
    const result = ticketResult(ticket, answer, reply, completion);
    if (answer.question) return result;
    result.activity = appendActivity(ticket, {
      kind: result.status === "done" ? "result" : "reply",
      authorId: request.agentId,
      text: reply,
    });
    if (result.status === "done") {
      result.resultTurn = request.id;
      if (ticket.creatorId && ticket.creatorId !== ticket.agentId)
        result.report = { state: "queued" };
    }
    return result;
  }

  claim(job: TicketJob, chat: ThreadAddress) {
    const item = this.tickets.current(job.ticket);
    // Being assigned is not permission to read the source or its inputs.
    const locations = this.access.locations();
    const requireSource = (project: string | null | undefined) => {
      if (project && locations.projects.includes(project))
        this.access.require({ agentId: chat.agentId, project });
    };
    requireSource(item.project);
    requireSource(item.chat?.project);
    if (job.kind === "report") {
      const expected = reportJob(item);
      if (
        item.report?.state !== "queued" ||
        item.status !== "done" ||
        chat.agentId !== expected.agentId ||
        chat.project !== expected.project
      )
        throw new Error("Stale report");
      this.tickets.save({ ...item, report: { state: "running" } });
      return;
    }
    if (job.kind === "consultation") {
      if (item.questions?.at(-1)?.consultation?.agentId !== chat.agentId)
        throw new Error("Wrong advisor");
      this.tickets.update(item, {
        questions: assignConsultation(item, chat.thread),
      });
      return;
    }
    if (job.kind === "ticket") {
      const previous = this.tickets.workerChat(item, chat.agentId);
      if (
        previous?.thread !== job.workerThread ||
        (previous && previous.thread !== chat.thread)
      )
        throw new Error("Stale worker conversation");
      const fixedProject = this.workerProject(item, job, previous);
      if (fixedProject) {
        if (fixedProject !== chat.project)
          throw new Error("Stale worker folder");
      } else
        this.access.checkSelected({
          agentId: chat.agentId,
          project: chat.project,
        });
    }
    const inputs = completedInputs(this.tickets, item);
    if (
      item.status !== "todo" ||
      item.agentId !== chat.agentId ||
      (item.approval && item.project !== chat.project) ||
      !inputs
    )
      throw new Error("Stale ticket");
    for (const input of inputs) requireSource(input.chat?.project);
    this.tickets.update(item, {
      status: "running",
      blockReason: null,
      chat,
      note: "",
      resultTurn: null,
    });
  }

  fail(job: TicketJob, workspace: boolean) {
    const reason: FailureReason = workspace ? "access" : "start";
    const ticket = this.tickets.current(job.ticket);
    if (job.kind === "report") {
      if (ticket.report?.state === "queued")
        this.tickets.update(ticket, { report: { state: "failed", reason } });
      return;
    }
    this.tickets.update(
      ticket,
      job.kind === "consultation"
        ? resolveConsultation(ticket, "unavailable")
        : { status: "blocked", blockReason: reason },
    );
  }
}
