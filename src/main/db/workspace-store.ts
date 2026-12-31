import { validateMentions } from "../mentions";
import { randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import type {
  ChatFile,
  ChatView,
  RunStatus,
  SendRequest,
} from "#shared/chat/conversation";
import type { Provider } from "#shared/chat/providers";
import {
  changeOffice,
  restoreManager,
  type Office,
  type OfficeCommand,
} from "#shared/office/team";
import {
  type AccessLevel,
  type ChatAddress,
  type ThreadAddress,
} from "#shared/workspace/locations";
import { ProjectAccessService } from "../workspace/project-access";
import { addProfiles } from "./team-changes";
import { prepareAgentRemoval } from "./remove-agent";
import { ProgressLedger } from "./progress-ledger";
import { ConversationRepository, turnKind } from "./conversation-repository";
import type {
  CompletionEdit,
  TicketChanges,
} from "../work/tickets/ticket-changes";
import type { Job } from "../work/job";
import { WorkService } from "../work/work-service";
import type { AgentAnswer } from "../providers/contract";
import { openDatabase, transaction } from "./database";
import type { ExecutionPolicy } from "#shared/workspace/execution";
import { MemoryRepository } from "../memory/memory-repository";

export class WorkspaceStore {
  readonly access: ProjectAccessService;
  readonly progress: ProgressLedger;
  readonly work: WorkService;
  readonly conversations: ConversationRepository;
  readonly db: DatabaseSync;
  readonly memory: MemoryRepository;

  constructor(
    path: string,
    private readonly preferredProvider?: Provider,
  ) {
    this.db = openDatabase(path);
    this.access = new ProjectAccessService(this.db, () => this.office());
    this.progress = new ProgressLedger(this.db);
    this.conversations = new ConversationRepository(this.db);
    this.work = new WorkService(this.db, this.access, () =>
      this.progress.earn("automation"),
    );
    this.memory = new MemoryRepository(this.db);
  }

  private setting(key: string) {
    return this.db.prepare("SELECT value FROM settings WHERE key=?").get(key)
      ?.value as string | undefined;
  }

  private set(key: string, value: string) {
    this.db
      .prepare(
        "INSERT INTO settings VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
      )
      .run(key, value);
  }

  open(seed: Office, defaults?: ExecutionPolicy) {
    this.progress.initialize();
    const saved = this.setting("office");
    const previous = saved ? (JSON.parse(saved) as Office) : seed;
    const office = restoreManager(previous);
    if (!saved || previous !== office) {
      // The first office and its execution policy must survive a crash together.
      transaction(this.db, () => {
        this.set("office", JSON.stringify(office));
        if (!saved && defaults) this.access.initializeExecution(defaults);
      });
    }
    return { office: this.office(), locations: this.locations() };
  }

  private savedOffice(): Office {
    return JSON.parse(this.setting("office") ?? "null") as Office;
  }

  office(): Office {
    const office = this.savedOffice();
    // Fill implicit defaults for this launch only. Explicit model choices survive a restart.
    if (this.preferredProvider && office) {
      for (const { agent } of office.assignments)
        agent.provider ??= this.preferredProvider;
    }
    return office;
  }

  change(command: OfficeCommand) {
    const next = changeOffice(this.savedOffice(), command);
    this.set("office", JSON.stringify(next));
    return this.office();
  }

  prepareRemoval(id: string) {
    if (this.busyAgents().has(id) || this.access.inUse(id))
      return "busy" as const;
    return prepareAgentRemoval(this.db, this.work, this.savedOffice(), id);
  }

  locations() {
    return this.access.locations();
  }

  addProject(
    address: ChatAddress,
    path: string,
    team: AccessLevel = "write",
    select = true,
  ) {
    return this.access.register(address, path, team, select);
  }

  busyAgents() {
    const active = this.db
      .prepare(
        "SELECT agent FROM turns JOIN threads ON threads.id=turns.thread WHERE turns.status='running'",
      )
      .all();
    return new Set(active.map(({ agent }) => String(agent)));
  }

  selectLocation(address: ChatAddress, location: string) {
    return this.access.select(address, location);
  }

  checkAddress(address: ChatAddress) {
    return this.access.checkSelected(address);
  }

  newChat(address: ChatAddress) {
    this.checkAddress(address);
    const id = randomUUID();
    this.db
      .prepare("INSERT INTO threads(id,project,agent) VALUES (?,?,?)")
      .run(id, address.project, address.agentId);
    return id;
  }

  ownsUpload(file: string, device: string) {
    return !!this.db
      .prepare("SELECT 1 FROM upload_devices WHERE file=? AND device=?")
      .get(file, device);
  }
  addDraftFiles(address: ThreadAddress, files: ChatFile[], device?: string) {
    this.checkAddress(address);
    this.conversations.checkThread(address);
    transaction(this.db, () => {
      const insert = this.db.prepare(
        "INSERT INTO chat_files(id,thread,name) VALUES(?,?,?)",
      );
      for (const file of files) {
        insert.run(file.id, address.thread, file.name);
        if (device)
          this.db
            .prepare("INSERT INTO upload_devices VALUES(?,?)")
            .run(file.id, device);
      }
    });
  }

  attachMaterials(request: SendRequest, job: Job, files: ChatFile[]) {
    transaction(this.db, () => {
      if (job.kind !== "ticket" || !this.work.canApply(job, request))
        throw new Error("Stale material request");
      const ticket = this.work.tickets.get(job.ticket.id);
      if (ticket.materialsForThread !== request.thread)
        throw new Error("Wrong material recipient");
      const insert = this.db.prepare(
        "INSERT INTO chat_files(id,thread,name) VALUES(?,?,?)",
      );
      const attach = this.db.prepare(
        "INSERT INTO turn_files(turn,file) VALUES(?,?)",
      );
      for (const file of files) {
        insert.run(file.id, request.thread, file.name);
        attach.run(request.id, file.id);
      }
      this.work.tickets.save({ ...ticket, materialsForThread: null });
    });
  }

  removeDraftFile(address: ThreadAddress, id: string) {
    this.checkAddress(address);
    this.conversations.checkThread(address);
    return (
      this.db
        .prepare(
          "DELETE FROM chat_files WHERE id=? AND thread=? AND NOT EXISTS(SELECT 1 FROM turn_files WHERE file=chat_files.id)",
        )
        .run(id, address.thread).changes !== 0
    );
  }

  chat(address: ChatAddress, thread?: string, device?: string): ChatView {
    const { specialist } = this.checkAddress(address);
    const latest =
      thread ??
      this.db
        .prepare(
          "SELECT id FROM threads WHERE agent=? AND COALESCE((SELECT c.automatic FROM turns t LEFT JOIN turn_context c ON c.turn=t.id WHERE t.thread=threads.id ORDER BY t.rowid LIMIT 1),0)=0 ORDER BY rowid DESC LIMIT 1",
        )
        .get(address.agentId)?.id;
    const id = typeof latest === "string" ? latest : this.newChat(address);
    return {
      ...(!latest && specialist && { firstTask: specialist }),
      ...this.conversations.transcript(
        { ...address, thread: id },
        undefined,
        device,
      ),
      ...this.access.threadProject(address.agentId, id),
    };
  }

  memories(address: ChatAddress) {
    this.checkAddress(address);
    return this.memory.memories(address);
  }
  start(request: SendRequest, provider: Provider, job?: Job, digest?: string) {
    const { id, thread, text } = request;
    if (job) this.access.require(request);
    else {
      this.checkAddress(request);
      this.conversations.checkThread(request);
    }
    const ids = request.fileIds ?? [];
    if (
      !Array.isArray(ids) ||
      ids.some((id) => typeof id !== "string") ||
      new Set(ids).size !== ids.length
    )
      throw new Error("Invalid attachments");
    const ticketIds = request.ticketIds ?? [];
    const ranges =
      JSON.stringify(validateMentions(text, request.mentions)) ?? null;
    const existing = this.db
      .prepare(
        "SELECT thread,text,c.tickets,c.project,m.ranges FROM turns LEFT JOIN turn_context c ON c.turn=turns.id LEFT JOIN turn_mentions m ON m.turn=turns.id WHERE id=?",
      )
      .get(id);
    if (existing) {
      const prior = this.db
        .prepare("SELECT file FROM turn_files WHERE turn=? ORDER BY rowid")
        .all(id);
      if (
        existing.thread !== thread ||
        existing.project !== request.project ||
        (existing.tickets ?? "[]") !== JSON.stringify(ticketIds) ||
        existing.text !== text ||
        existing.ranges !== ranges ||
        prior.length !== ids.length ||
        prior.some((row, i) => row.file !== ids[i])
      )
        throw new Error("Message conflict");
      return false;
    }
    const attached = this.work.attached(ticketIds);
    transaction(this.db, () => {
      if (
        job &&
        "ticket" in job &&
        (job.workerThread === thread || job.ticket.chat?.thread === thread)
      ) {
        this.conversations.checkThread(request);
      } else if (job)
        this.db
          .prepare("INSERT INTO threads(id,project,agent) VALUES (?,?,?)")
          .run(thread, request.project, request.agentId);
      if (digest)
        this.db
          .prepare("INSERT INTO accepted_commands VALUES(?,?)")
          .run("turn/" + id, digest);
      this.access.bindFolder(request);
      this.db
        .prepare(
          "INSERT INTO turns(id,thread,text,provider,status) VALUES (?,?,?,?,'running')",
        )
        .run(id, thread, text, provider);
      if (ranges)
        this.db
          .prepare("INSERT INTO turn_mentions(turn,ranges) VALUES(?,?)")
          .run(id, ranges);
      const kind =
        job?.kind === "consultation" || job?.kind === "report"
          ? turnKind.consultation
          : job
            ? turnKind.job
            : turnKind.manual;
      this.db
        .prepare(
          "INSERT INTO turn_context(turn,tickets,automatic,project) VALUES(?,?,?,?)",
        )
        .run(id, JSON.stringify(ticketIds), kind, request.project);
      if (job)
        this.work.claim(job, {
          thread,
          agentId: request.agentId,
          project: request.project,
        });
      if (job?.kind === "ticket") this.progress.earn("delegate");
      const attach = this.db.prepare(
        "INSERT INTO turn_files(turn,file) SELECT ?,id FROM chat_files WHERE id=? AND thread=?",
      );
      for (const file of ids) {
        if (!attach.run(id, file, thread).changes)
          throw new Error("Unknown attachment");
      }
      this.db
        .prepare("INSERT INTO turn_work(turn,started_at) VALUES(?,?)")
        .run(id, Date.now());
      this.db
        .prepare(
          "UPDATE threads SET title=substr(COALESCE(NULLIF(?,''),(SELECT name FROM chat_files WHERE id=?),''),1,60) WHERE id=? AND title=''",
        )
        .run(
          job && "ticket" in job
            ? `TASK-${job.ticket.id} · ${job.ticket.title}`
            : text || (attached.length ? "TASK-" + attached[0]!.id : ""),
          ids[0] ?? null,
          thread,
        );
    });
    return true;
  }

  useProject(request: SendRequest, job?: Job) {
    this.access.require(request);
    transaction(this.db, () => {
      this.conversations.checkThread(request);
      const changed = this.db
        .prepare(
          `UPDATE turn_context SET project=? WHERE turn=?
        AND EXISTS(SELECT 1 FROM turns WHERE id=turn_context.turn AND thread=? AND status='running')
        AND NOT EXISTS(SELECT 1 FROM turn_reviews r WHERE r.turn=turn_context.turn)`,
        )
        .run(request.project, request.id, request.thread);
      if (!changed.changes)
        throw new Error("Cannot move an inactive or edited turn");
      if (job) {
        if (job.kind !== "ticket" || !this.work.canApply(job, request))
          throw new Error("Invalid assignment");
        const ticket = this.work.tickets.get(job.ticket.id);
        this.work.tickets.save({
          ...ticket,
          worktreeProject: null,
          chat: {
            agentId: request.agentId,
            thread: request.thread,
            project: request.project,
          },
        });
      }
      this.access.bindFolder(request);
    });
  }

  finish(
    request: SendRequest,
    status: RunStatus,
    answer: Partial<AgentAnswer> = {},
    job?: Job,
    {
      actorId = request.agentId,
      changes,
    }: { actorId?: string; changes?: TicketChanges } = {},
  ) {
    const { reply = "", memories = [] } = answer;
    transaction(this.db, () => {
      const updated = this.db
        .prepare(
          "UPDATE turns SET status=?,reply=? WHERE id=? AND status='running'",
        )
        .run(status, reply, request.id);
      if (!updated.changes) return;
      if (status === "complete" && (changes || answer.tool)) {
        if (
          (job &&
            ((changes?.kind !== "update" && changes?.kind !== "goal") ||
              answer.outcome !== "done" ||
              answer.question ||
              !this.work.canApply(job, request))) ||
          answer.workflow ||
          answer.approvalTitle ||
          answer.tickets?.length ||
          (changes && answer.tool)
        )
          throw new Error("Conflicting office operations");
      }
      let completion: CompletionEdit | undefined;
      if (status === "complete" && changes) {
        if (actorId !== request.agentId)
          throw new Error("Invalid ticket author");
        const applied = this.work.applyTicketChanges(request, changes, job);
        const { ids } = applied;
        completion = applied.completion;
        this.conversations.activity(
          request.id,
          changes.kind === "goal"
            ? { kind: "edit", detail: changes.name }
            : {
                kind:
                  changes.kind === "update"
                    ? "ticketsUpdated"
                    : "ticketsDeleted",
                detail: ids.map((id) => "TASK-" + id).join(", "),
                ...(changes.kind === "update" && { updatedTicketIds: ids }),
              },
        );
      }
      if (status === "complete" && answer.tool) {
        if (answer.tool.name !== "create_agents")
          throw new Error("Invalid team change");
        const { office, added } = addProfiles(
          this.savedOffice(),
          actorId,
          answer.tool.agents,
        );
        this.set("office", JSON.stringify(office));
        this.conversations.activity(request.id, {
          kind: "teamAdded",
          detail: added.map((agent) => agent.name).join(", "),
          addedAgentIds: added.map((agent) => agent.id),
        });
      }
      this.db
        .prepare("UPDATE turn_work SET finished_at=? WHERE turn=?")
        .run(Date.now(), request.id);
      this.work.finish(
        request,
        job,
        status === "complete" ? answer : null,
        status === "complete" ? reply : "",
        status,
        completion,
      );
      if (status !== "complete") return;
      this.db
        .prepare(
          "UPDATE provider_sessions SET last_turn=? WHERE thread=? AND provider=(SELECT provider FROM turns WHERE id=?)",
        )
        .run(request.id, request.thread, request.id);
      this.progress.recordTime(request.id);
      if (!job) {
        this.progress.earn("chat");
        if (this.memory.save(request, memories)) this.progress.earn("memory");
      } else if (job.kind === "consultation") {
        const last = this.work.tickets.get(job.ticket.id).questions?.at(-1);
        if (
          last?.reply &&
          last.consultation?.thread === request.thread &&
          !last.consultation.escalation
        )
          this.progress.earn("teamwork");
      }
    });
  }

  updateMemory(address: ChatAddress, id: number, text: string | null) {
    this.checkAddress(address);
    this.memory.updateMemory(address, id, text);
  }
}
