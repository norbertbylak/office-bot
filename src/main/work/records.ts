import type { Goal } from "#shared/work/board";
import type { Provider } from "#shared/chat/providers";
import type { DatabaseSync } from "node:sqlite";
import { completedTicketReply, turnKind } from "../db/conversation-repository";
import { goalName } from "./validation";
import type { Revision } from "#shared/work/revision";
import { ticketLimits, type Ticket } from "#shared/work/tickets";
import type { Workflow, Run } from "#shared/work/workflows";

type Tables = { tickets: Ticket; workflows: Workflow; workflow_runs: Run };
class Records<K extends keyof Tables> {
  constructor(
    protected readonly db: DatabaseSync,
    protected readonly table: K,
  ) {}

  protected read(row: Record<string, unknown>): Tables[K] {
    return {
      ...(JSON.parse(String(row.data)) as Tables[K]),
      id: Number(row.id),
    };
  }

  find(id: number) {
    const row = this.db
      .prepare(`SELECT * FROM ${this.table} WHERE id=?`)
      .get(id);
    return row && this.read(row);
  }

  get(id: number) {
    const record = this.find(id);
    if (!record) throw new Error("Missing record");
    return record;
  }

  list() {
    return this.db
      .prepare(`SELECT * FROM ${this.table} ORDER BY id DESC`)
      .all()
      .map((row) => this.read(row));
  }

  save(value: Tables[K]) {
    const { id, ...data } = value;
    if (
      !this.db
        .prepare(`UPDATE ${this.table} SET data=? WHERE id=?`)
        .run(JSON.stringify(data), id).changes
    )
      throw new Error("Missing record");
  }
}

export class RunRecords extends Records<"workflow_runs"> {
  constructor(db: DatabaseSync) {
    super(db, "workflow_runs");
  }

  override save(run: Run) {
    if (["working", "waiting", "queued"].includes(run.status))
      return super.save(run);
    const history = { ...run };
    delete history.pendingState;
    delete history.checkpoints;
    super.save(history);
  }

  add(value: Omit<Run, "id">) {
    const result = this.db
      .prepare("INSERT INTO workflow_runs(flow,data) VALUES(?,?)")
      .run(value.flowId, JSON.stringify(value));
    return Number(result.lastInsertRowid);
  }

  active() {
    return this.db
      .prepare(
        "SELECT * FROM workflow_runs WHERE json_extract(data,'$.status') IN ('queued','working','waiting') ORDER BY id DESC",
      )
      .all()
      .map((row) => this.read(row));
  }

  recent() {
    return this.db
      .prepare(
        // Drive the query from workflows so the runs_flow index limits each lookup.
        `SELECT r.id, json_set(r.data, '$.summary', substr(json_extract(r.data,'$.summary'), 1, 600)) AS data
           FROM workflows w CROSS JOIN workflow_runs r
          WHERE r.id IN (
            SELECT id FROM workflow_runs WHERE flow=w.id ORDER BY id DESC LIMIT 20
          )
          ORDER BY r.id DESC`,
      )
      .all()
      .map((row) => this.read(row));
  }

  busy(flowId: number) {
    return Boolean(
      this.db
        .prepare(
          "SELECT 1 FROM workflow_runs WHERE flow=? AND json_extract(data,'$.status') IN ('queued','working','waiting')",
        )
        .get(flowId),
    );
  }
}

class VersionedRecords<K extends "tickets" | "workflows"> extends Records<K> {
  add(value: Omit<Tables[K], "id">) {
    const result = this.db
      .prepare(`INSERT INTO ${this.table}(data) VALUES(?)`)
      .run(JSON.stringify(value));
    return Number(result.lastInsertRowid);
  }

  current(expected: Revision) {
    const item = this.get(expected.id);
    if (item.version !== expected.version) throw new Error("Stale change");
    return item;
  }
}

export class WorkflowRecords extends VersionedRecords<"workflows"> {
  constructor(db: DatabaseSync) {
    super(db, "workflows");
  }

  due(now: number) {
    return this.db
      .prepare(
        "SELECT * FROM workflows WHERE json_extract(data, '$.next') <= ? ORDER BY id DESC",
      )
      .all(now)
      .map((row) => this.read(row));
  }
}

export class TicketRecords extends VersionedRecords<"tickets"> {
  constructor(db: DatabaseSync) {
    super(db, "tickets");
  }

  // The worker turn is authoritative if the last result was saved as a
  // comment-sized excerpt. Never replace a different or edited comment.
  protected override read(row: Record<string, unknown>) {
    const ticket = super.read(row);
    if (!ticket.resultTurn || !ticket.chat) return ticket;
    const result = ticket.activity?.findLast(
      (entry) => entry.kind === "result",
    );
    if (result?.text.length !== ticketLimits.comment) return ticket;
    const reply = completedTicketReply(this.db, ticket);
    if (reply?.startsWith(result.text)) result.text = reply;
    return ticket;
  }

  bindWorkerThread(thread: string, project: string, ticket: number) {
    this.db
      .prepare(
        "INSERT OR IGNORE INTO thread_worktrees(thread,project,ticket) VALUES(?,?,?)",
      )
      .run(thread, project, ticket);
  }

  forWorkerThread(thread: string, project: string) {
    const row = this.db
      .prepare(
        "SELECT ticket FROM thread_worktrees WHERE thread=? AND project=?",
      )
      .get(thread, project);
    return row && { id: Number(row.ticket), worktreeProject: project };
  }

  workerChat(ticket: Ticket, agentId: string) {
    if (ticket.chat?.agentId === agentId) return ticket.chat;
    // A handoff proves this agent worked in the current ticket scope, even
    // when the agent switched working directories. Moving scope clears activity.
    const handedOff = ticket.activity?.some(
      (entry) => entry.kind === "handoff" && entry.authorId === agentId,
    );
    if (
      !handedOff &&
      !ticket.activity?.some(({ kind }) => kind === "assignment")
    )
      return undefined;
    const row = this.db
      .prepare(
        `
      SELECT t.thread, c.project FROM turns t
      JOIN turn_context c ON c.turn=t.id
      JOIN threads h ON h.id=t.thread
      WHERE h.agent=? AND c.automatic=? AND json_extract(c.tickets,'$[0]')=? AND t.status<>'running'
        AND (? OR c.project=?)
      ORDER BY t.rowid DESC LIMIT 1
    `,
      )
      .get(
        agentId,
        turnKind.job,
        ticket.id,
        Number(!!handedOff),
        ticket.project,
      );
    return (
      row && {
        agentId,
        thread: String(row.thread),
        project: String(row.project),
      }
    );
  }

  goalName(id: number) {
    const row = this.db
      .prepare("SELECT name FROM ticket_goals WHERE id=?")
      .get(id);
    return row && String(row.name);
  }

  goals(): Goal[] {
    return this.db
      .prepare("SELECT id, name FROM ticket_goals ORDER BY name COLLATE NOCASE")
      .all()
      .map((row) => ({ id: Number(row.id), name: String(row.name) }));
  }

  // Creation and assignment share the ticket transaction. Reuse an existing
  // name even if another editor saved it while this draft was open.
  findOrCreateGoal(input: string) {
    const name = goalName.parse(input);
    const key = name.toLowerCase();
    const existing = this.goals().find(
      (goal) => goal.name.toLowerCase() === key,
    );
    if (existing) return existing.id;
    return Number(
      this.db.prepare("INSERT INTO ticket_goals(name) VALUES(?)").run(name)
        .lastInsertRowid,
    );
  }

  forPlan(source: string) {
    return this.db
      .prepare(
        "SELECT * FROM tickets WHERE json_extract(data,'$.source')=? ORDER BY id",
      )
      .all(source)
      .map((row) => this.read(row));
  }

  reports(state: "queued" | "running") {
    return this.db
      .prepare(
        "SELECT * FROM tickets WHERE json_extract(data,'$.report.state')=? ORDER BY id",
      )
      .all(state)
      .map((row) => this.read(row));
  }

  count() {
    return Number(
      this.db.prepare("SELECT count(*) AS total FROM tickets").get()?.total,
    );
  }

  index(project: string, limit: number) {
    // Limit after scoping, so activity in other folders cannot crowd out this board.
    const rows = this.db
      .prepare(
        `
      SELECT id, data, count(*) OVER () AS total FROM tickets
      WHERE json_extract(data,'$.project') IS NULL OR json_extract(data,'$.project') = ?
         OR json_extract(data,'$.project') GLOB 'private:*'
      ORDER BY id DESC LIMIT ?
    `,
      )
      .all(project, limit);
    return {
      items: rows.map((row) => this.read(row)),
      count: Number(rows[0]?.total ?? 0),
    };
  }

  latestPlan(thread: string, project: string) {
    const row = this.db
      .prepare(
        `
      SELECT t.id FROM turns t JOIN turn_context c ON c.turn=t.id
      JOIN tickets k ON json_extract(k.data,'$.source')=t.id
      WHERE t.thread=? AND c.project=? AND c.automatic=? AND json_extract(k.data,'$.approval') IS NULL
      GROUP BY t.id HAVING count(*) > 1 ORDER BY t.rowid DESC LIMIT 1
    `,
      )
      .get(thread, project, turnKind.manual);
    return row && String(row.id);
  }

  recentResults(thread: string, project: string, provider: Provider) {
    return this.db
      .prepare(
        `
      SELECT tickets.* FROM tickets
      JOIN turns ON turns.id = json_extract(tickets.data, '$.source')
      JOIN turn_context c ON c.turn=turns.id
      WHERE turns.thread = ? AND c.project = ? AND turns.provider = ? AND json_extract(tickets.data, '$.status') = 'done'
      ORDER BY json_extract(tickets.data, '$.completedAt') DESC, tickets.id DESC LIMIT 6
    `,
      )
      .all(thread, project, provider)
      .map((row) => this.read(row));
  }

  remove(id: number) {
    this.db.prepare("DELETE FROM tickets WHERE id=?").run(id);
    this.db
      .prepare("DELETE FROM drafts WHERE key=? OR key GLOB ? OR key GLOB ?")
      .run("comment:" + id, "ticket:" + id + ":*", "answer:" + id + ":*");
  }

  mentioned(ids: number[]) {
    if (!ids.length) return [];
    return this.db
      .prepare(
        "SELECT * FROM tickets WHERE id IN (SELECT value FROM json_each(?)) ORDER BY id DESC LIMIT 8",
      )
      .all(JSON.stringify(ids))
      .map((row) => this.read(row));
  }

  hasStatusOutside(ids: string[]) {
    return Boolean(
      this.db
        .prepare(
          "SELECT 1 FROM tickets WHERE json_extract(data, '$.status') NOT IN (SELECT value FROM json_each(?)) LIMIT 1",
        )
        .get(JSON.stringify(ids)),
    );
  }

  inStages(...stages: string[]) {
    return this.db
      .prepare(
        "SELECT * FROM tickets WHERE json_extract(data, '$.status') IN (SELECT value FROM json_each(?)) ORDER BY id",
      )
      .all(JSON.stringify(stages))
      .map((row) => this.read(row));
  }

  update(ticket: Ticket, patch: Partial<Ticket>) {
    const next = { ...ticket, ...patch, version: ticket.version + 1 };
    if (next.status !== "done") delete next.completedAt;
    else if (ticket.status !== "done") next.completedAt = Date.now();
    this.save(next);
  }
}
