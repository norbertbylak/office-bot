import { officeOwnerId } from "#shared/office/team";
import { trimWithMentions } from "../../mentions";
import type { ProjectAccessService } from "../../workspace/project-access";
import type { DatabaseSync } from "node:sqlite";
import { chatLimits, type SendRequest } from "#shared/chat/conversation";
import type { TicketComment, WorkAnswer } from "#shared/work/board";
import {
  appendActivity,
  canMessageAgent,
  deliverMessage,
  outputQuestion,
  messageRecipient,
  resolveConsultation,
} from "#shared/work/decision";
import type { Revision } from "#shared/work/revision";
import {
  hasAgent,
  ticketLimits,
  ticketLocked,
  rejected,
  visibleInProject,
  isAutomaticStatus,
  defaultStages,
  stages,
  type Ticket,
  type TicketStatus,
} from "#shared/work/tickets";
import {
  privateSpace,
  projectForPeer,
  projectAccess,
} from "#shared/workspace/locations";
import {
  waitingForInputs,
  referencingTicket,
  sameProject,
  retainedProject,
} from "#shared/work/dependencies";
import {
  LinkedTicket,
  TicketConflict,
  type CompletionEdit,
  type TicketChanges,
  type TicketSave,
} from "./ticket-changes";
import { planOrder, validateDependencies } from "./dependencies";
import { recoveryFor } from "./recovery";
import type { TicketJob } from "../job";
import { TicketRecords } from "../records";
import { ticketTitle, validateStatuses, validateTicket } from "../validation";

export class AgentRequired extends Error {}

export class TicketService {
  readonly tickets: TicketRecords;

  constructor(
    private readonly db: DatabaseSync,
    private readonly access: ProjectAccessService,
  ) {
    this.tickets = new TicketRecords(db);
  }

  recovery(ticket: Ticket) {
    return recoveryFor(this.db, ticket);
  }

  statuses() {
    const row = this.db
      .prepare("SELECT value FROM settings WHERE key='statuses'")
      .get();
    if (!row) return stages.map((id) => ({ id, label: defaultStages[id] }));
    const saved = JSON.parse(String(row.value)) as TicketStatus[];
    for (const id of stages) {
      if (saved.some((status) => status.id === id)) continue;
      const names = new Set(saved.map((status) => status.label.toLowerCase()));
      let label = defaultStages[id];
      for (let suffix = 2; names.has(label.toLowerCase()); suffix++)
        label = defaultStages[id] + " " + suffix;
      saved.push({ id, label });
    }
    return saved;
  }

  setStatuses(previous: TicketStatus[], statuses: TicketStatus[]) {
    if (JSON.stringify(previous) !== JSON.stringify(this.statuses()))
      throw new Error("Stale settings");
    const rows = validateStatuses(statuses);
    if (this.tickets.hasStatusOutside(rows.map((row) => row.id)))
      throw new Error("Status is in use");
    this.db
      .prepare("INSERT OR REPLACE INTO settings VALUES ('statuses',?)")
      .run(JSON.stringify(rows));
  }

  private validateDraft({ draft, newGoal }: TicketSave) {
    const validated = validateTicket(draft, this.statuses());
    if (newGoal !== undefined) {
      validated.goalId = this.tickets.findOrCreateGoal(newGoal);
    } else if (
      validated.goalId != null &&
      !this.tickets.goalName(validated.goalId)
    ) {
      throw new TicketConflict();
    }
    return validated;
  }

  save(
    input: TicketSave,
    origin?: { source: string; creatorId: string; followUpOf?: number },
    authorId: string | null = null,
  ) {
    const item = input.current
      ? this.tickets.current(input.current)
      : undefined;
    const validated = this.validateDraft(input);
    const { agentId } = validated;
    let project = validated.project ?? retainedProject(item, agentId);
    if (agentId && agentId !== officeOwnerId) {
      project ??= this.access.current(agentId);
      this.access.require({ agentId, project });
    } else if (project && !this.access.locations().projects.includes(project))
      throw new Error("Unknown project");
    const draft = { ...validated, project };
    validateDependencies(this.tickets, draft, item);
    if (item) {
      if (
        authorId &&
        draft.status === "done" &&
        item.status !== "done" &&
        (item.agentId === officeOwnerId || agentId === officeOwnerId)
      )
        throw new TicketConflict();
      if (rejected(item) || item.approval || isAutomaticStatus(item.status))
        throw new Error("Ticket is busy");
      if (item.report?.state === "running" || item.report?.state === "queued")
        throw new Error("Report in progress");
      const keep =
        draft.status === "done" &&
        item.agentId === draft.agentId &&
        item.project === draft.project;
      this.tickets.update(item, {
        ...draft,
        mentions: draft.mentions,
        syncError: false,
        ...(!keep && { report: null }),
        ...(item.agentId !== agentId && {
          messageAt: null,
          blockReason: null,
          chat: null,
          materialsForThread: null,
          activity: appendActivity(item, {
            kind: "assignment",
            authorId,
            toId: agentId,
            text: "",
          }),
        }),
        ...(!sameProject(item.project, project) && {
          blockReason: null,
          source: null,
          worktreeProject: null,
          chat: null,
          note: "",
          resultTurn: null,
          messageAt: null,
          questions: [],
          materialsForThread: null,
          activity: [],
          creatorId: null,
        }),
      });
      return item.id;
    } else {
      return this.tickets.add({
        ...origin,
        ...draft,
        ...(draft.status === "done" && { completedAt: Date.now() }),
        version: 1,
        source: origin?.source ?? null,
        chat: null,
        note: "",
        syncError: false,
      });
    }
  }

  applyChanges(
    request: SendRequest,
    changes: TicketChanges,
    assignedId?: number,
  ) {
    // The selection came from the prompt. Recheck access and revisions inside
    // the turn transaction, including time spent waiting for confirmation.
    if (this.access.require(request) !== "write") throw new TicketConflict();
    if (changes.kind === "goal") {
      this.tickets.findOrCreateGoal(changes.name);
      return { ids: [], completion: undefined };
    }
    if (changes.kind === "update") {
      let completion: CompletionEdit | undefined;
      const ids = changes.items.map((edit) => {
        const { current, draft } = edit;
        if (current.id === assignedId) {
          // The worker result owns this revision. Saving it here would invalidate
          // the running job before its reply and activity can be recorded.
          const ticket = this.tickets.current(current);
          if (
            ticket.status !== "running" ||
            ticket.approval ||
            ticket.agentId !== request.agentId ||
            (draft.agentId !== ticket.agentId &&
              !(
                draft.agentId === officeOwnerId && draft.status === "review"
              )) ||
            (ticket.project &&
              this.access.require({
                agentId: request.agentId,
                project: ticket.project,
              }) !== "write")
          )
            throw new TicketConflict();
          const {
            title,
            description,
            status,
            mentions,
            goalId,
            agentId,
            project,
          } = this.validateDraft(edit);
          completion = {
            title,
            description,
            status,
            mentions,
            goalId,
            agentId,
            project: project ?? null,
          };
          return ticket.id;
        }
        this.editable(current, request.project);
        return this.save(edit, undefined, request.agentId);
      });
      return { ids, completion };
    }
    const ids = this.remove(
      changes.items.map((current) => ({
        current,
        position: current.activity?.length ?? 0,
      })),
      request.project,
    );
    return { ids, completion: undefined };
  }

  private editable(expected: Revision, project?: string) {
    const current = this.tickets.current(expected);
    if (
      ticketLocked(current) ||
      (project !== undefined && !visibleInProject(current, project))
    )
      throw new TicketConflict();
    return current;
  }

  remove(items: { current: Revision; position: number }[], project?: string) {
    const ids = new Set(items.map(({ current }) => current.id));
    if (referencingTicket(this.tickets.list(), ids)) throw new LinkedTicket();
    for (const { current, position } of items) {
      const ticket = this.editable(current, project);
      if ((ticket.activity?.length ?? 0) !== position)
        throw new TicketConflict();
      this.tickets.remove(ticket.id);
    }
    return [...ids];
  }

  comment(
    { current, position, text, mentions, recipientId }: TicketComment,
    authorId: string | null,
  ) {
    const ticket = this.tickets.current(current);
    const history = ticket.activity ?? [];
    if (
      ticket.approval ||
      history.length !== position ||
      typeof text !== "string" ||
      !text.trim() ||
      text.length > ticketLimits.comment
    )
      throw new Error("Invalid comment");
    const entry = {
      authorId,
      text: text.trim(),
      ...trimWithMentions(text, mentions),
    };
    const target =
      authorId === null &&
      canMessageAgent(ticket) &&
      !waitingForInputs(ticket, (id) => this.tickets.get(id))
        ? messageRecipient(entry.text, entry.mentions)
        : undefined;
    if (target?.agentId !== recipientId) throw new TicketConflict();
    if (target) {
      const agentId = target.agentId;
      if (this.access.agent(agentId).name !== target.name)
        throw new TicketConflict();
      const project = retainedProject(ticket, agentId) ?? privateSpace(agentId);
      this.access.require({ agentId, project });
      const activity = appendActivity(ticket, {
        ...entry,
        kind: "queued",
        toId: agentId,
      });
      const next = { ...ticket, activity };
      if (ticket.status === "running") this.tickets.save(next);
      else
        this.tickets.update(
          ticket,
          deliverMessage(next, activity.at(-1)!, project),
        );
      return;
    }
    // Appending a note must not invalidate an in-flight job's revision.
    this.tickets.save({
      ...ticket,
      activity: appendActivity(ticket, { ...entry, kind: "comment" }),
    });
  }

  takeQuestion(expected: Revision) {
    const ticket = this.tickets.current(expected);
    this.tickets.update(ticket, resolveConsultation(ticket, "takeover"));
    return ticket.questions?.at(-1)?.consultation?.thread;
  }

  retryRevision(expected: Revision) {
    const ticket = this.tickets.current(expected);
    if (
      !ticket.approval ||
      ticket.status !== "blocked" ||
      !ticket.agentId ||
      !ticket.project ||
      !this.access.canUse({ agentId: ticket.agentId, project: ticket.project })
    )
      throw new Error("Cannot retry revision");
    this.tickets.update(ticket, { status: "todo" });
  }

  queue(references: Revision[]) {
    for (const ref of references) {
      const item = this.tickets.current(ref);
      if (!hasAgent(item.agentId))
        throw new AgentRequired("Assign an agent before starting work");
      if (
        item.status !== "backlog" ||
        !item.project ||
        !this.access.canUse({ agentId: item.agentId, project: item.project })
      )
        throw new Error("Cannot queue");
      this.tickets.update(item, { status: "todo" });
    }
  }

  attached(ids: number[]) {
    if (
      !Array.isArray(ids) ||
      ids.length > chatLimits.attachedTickets ||
      ids.some((id) => !Number.isSafeInteger(id)) ||
      new Set(ids).size !== ids.length
    )
      throw new Error("Invalid tickets");
    return ids.map((id) => this.tickets.get(id));
  }

  propose(
    request: SendRequest,
    drafts: WorkAnswer["tickets"] = [],
    job?: TicketJob,
  ) {
    if (!Array.isArray(drafts)) throw new Error("Invalid tickets");
    if (!drafts.length) return;
    const locations = this.access.locations();
    const parent = job?.ticket;
    const readOnly =
      job?.kind === "report" || projectAccess(locations, request) === "read";
    const batch: number[] = [];
    for (const { index, draft, dependencies } of planOrder(
      drafts,
      this.tickets,
      request.project,
    )) {
      if (readOnly && draft.goal != null) throw new TicketConflict();
      const id = this.save(
        {
          ...(draft.goal != null && { newGoal: draft.goal }),
          draft: {
            ...draft,
            dependsOn: dependencies(batch),
            project:
              draft.agentId && draft.agentId !== officeOwnerId
                ? projectForPeer(request, draft.agentId)
                : locations.projects.includes(request.project)
                  ? request.project
                  : null,
            status: draft.backlog === false && !readOnly ? "todo" : "backlog",
          },
        },
        {
          source: parent?.source ?? request.id,
          creatorId: request.agentId,
          ...(parent && { followUpOf: parent.id }),
        },
      );
      batch[index] = id;
    }
  }

  requestApproval(
    chat: SendRequest,
    title: string,
    output: string,
    runId: number | null = null,
  ) {
    const { thread, project, agentId } = chat;
    return this.tickets.add({
      title: ticketTitle.parse(title),
      description: "",
      status: "question",
      agentId: null,
      project,
      chat: { thread, project, agentId },
      source: chat.id,
      version: 1,
      note: "",
      syncError: false,
      approval: { runId },
      questions: [outputQuestion(1, agentId, output)],
    });
  }
}
