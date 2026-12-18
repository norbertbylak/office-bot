import type { WorkCommand } from "#shared/work/board";
import { ProjectAccessDenied } from "../workspace/project-access";
import type { ChatService } from "../chat/chat-service";
import { jobRequest, type Job } from "./job";
import { reviewLink, reviewStatus } from "./tickets/pull-requests";

const tickInterval = 5_000;
const reviewInterval = 5 * 60_000;

export class Dispatcher {
  private readonly work;
  private timer: ReturnType<typeof setInterval> | undefined;
  private nextPoll = 0;
  private polling = false;
  private stopped = false;

  constructor(
    private readonly chat: ChatService,
    private readonly changed: () => void,
    private readonly check = reviewStatus,
  ) {
    this.work = chat.store.work;
  }

  start() {
    if (this.timer) return;
    this.stopped = false;
    this.timer = setInterval(() => this.tick(), tickInterval);
    this.tick();
  }

  shutdown() {
    this.stopped = true;
    clearInterval(this.timer);
    this.timer = undefined;
  }

  change(command: WorkCommand) {
    const interruptedThread = this.work.change(command);
    if (interruptedThread) this.chat.stopJob(interruptedThread);
    this.changed();
    this.tick();
  }

  tick(now = Date.now()) {
    if (this.work.schedule(now)) this.changed();
    const busy = this.chat.store.busyAgents();
    for (const job of this.work.queuedJobs()) {
      if (busy.has(job.agentId)) continue;
      if (this.startJob(job)) busy.add(job.agentId);
    }
    if (now >= this.nextPoll && !this.polling) void this.poll(now);
  }

  private startJob(job: Job) {
    try {
      const access = this.chat.store.access;
      const previous =
        "run" in job ? job.flow.steps[job.run.index - 1]?.project : undefined;
      // A step can receive the previous output only while it can still read its project.
      const canReceive =
        !previous ||
        !access.locations().projects.includes(previous) ||
        access.canUse({ agentId: job.agentId, project: previous });
      if (!canReceive || !access.canUse(job)) {
        this.work.fail(job, true);
      } else {
        this.chat.sendMessage(jobRequest(job), job);
        return true;
      }
    } catch (error) {
      this.work.fail(job, error instanceof ProjectAccessDenied);
    }
    this.changed();
    return false;
  }

  async poll(now = Date.now()) {
    if (this.polling) return;
    this.polling = true;
    try {
      for (const ticket of this.work.tickets.inStages("review")) {
        const link = reviewLink(ticket.description);
        if (!link) continue;
        this.nextPoll = now + reviewInterval;
        const status = await this.check(link).catch(() => null);
        if (this.stopped) return;
        if (this.work.tickets.find(ticket.id)?.version !== ticket.version)
          continue;
        if (status !== null && status !== ticket.status) {
          this.work.tickets.update(ticket, { status, syncError: false });
        } else if (ticket.syncError !== (status === null)) {
          this.work.tickets.save({ ...ticket, syncError: status === null });
        } else continue;
        this.changed();
      }
    } finally {
      this.polling = false;
    }
  }
}
