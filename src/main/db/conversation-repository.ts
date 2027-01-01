import type { Ticket } from "#shared/work/tickets";
import { deflateRawSync, inflateRawSync } from "node:zlib";
import { randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import type {
  ChatFile,
  ChatView,
  Conversation,
  Turn,
  WorkStep,
  SendRequest,
} from "#shared/chat/conversation";
import type { Provider } from "#shared/chat/providers";
import {
  summarize,
  type TurnReview,
  type ReviewSummary,
} from "#shared/chat/review";
import type { ChatAddress, ThreadAddress } from "#shared/workspace/locations";

// turn_context.automatic also distinguishes internal questions from visible jobs.
export const turnKind = { manual: 0, job: 1, consultation: 2 } as const;

export function completedTicketReply(db: DatabaseSync, ticket: Ticket) {
  if (!ticket.chat || !ticket.resultTurn) return;
  const turn = db
    .prepare(
      "SELECT reply FROM turns WHERE id=? AND thread=? AND status='complete'",
    )
    .get(ticket.resultTurn, ticket.chat.thread);
  return typeof turn?.reply === "string" ? turn.reply : undefined;
}

export class ConversationRepository {
  constructor(private readonly db: DatabaseSync) {}

  // Older assignments embedded a copy of the ticket and question before the answer.
  private messageText(row: Record<string, unknown>) {
    const text = String(row.text);
    if (row.automatic !== turnKind.job || !text.startsWith("TASK-"))
      return text;
    const [id] = JSON.parse(String(row.tickets)) as number[];
    if (!id || !text.startsWith("TASK-" + id + " · ")) return text;
    const ticket = this.db
      .prepare("SELECT data FROM tickets WHERE id=?")
      .get(id);
    if (!ticket) return text;
    const { questions } = JSON.parse(String(ticket.data)) as Ticket;
    for (const { reply } of questions ?? []) {
      if (!reply) continue;
      const answer = [reply.choice, reply.comment].filter(Boolean).join("\n");
      if (text === answer || text.endsWith("\n" + answer)) return answer;
    }
    return "";
  }

  // For a ticket, put worker threads ahead of planning or attachment-only chats.
  // Team history without a ticket stays in chronological order.
  history(ticket?: number, device?: string): Conversation[] {
    return this.db
      .prepare(
        `
        SELECT h.id AS thread, h.project, h.agent AS agentId, h.title,
          h.id=(SELECT origin.thread FROM tickets k
            JOIN turns origin ON origin.id=json_extract(k.data,'$.source')
            JOIN turn_context c ON c.turn=origin.id
            WHERE k.id=$ticket AND c.automatic=${turnKind.manual}) AS isPlan,
          (SELECT origin.thread FROM turns first
            JOIN turn_context c ON c.turn=first.id
            JOIN tickets k ON k.id=json_extract(c.tickets,'$[0]')
            JOIN turns origin ON origin.id=json_extract(k.data,'$.source')
            JOIN turn_context root ON root.turn=origin.id
            WHERE first.thread=h.id AND c.automatic=${turnKind.job} AND root.automatic=${turnKind.manual}
            AND NOT EXISTS (SELECT 1 FROM turns t JOIN turn_context ctx ON ctx.turn=t.id
              WHERE t.thread=h.id AND ctx.automatic=${turnKind.manual})
            ORDER BY first.rowid LIMIT 1) AS planThread,
          w.started_at AS startedAt, last.status, substr(last.reply,1,120) AS preview,
          (SELECT f.name FROM chat_files f LEFT JOIN upload_devices d ON d.file=f.id
            WHERE f.thread=h.id AND d.device IS $device AND NOT EXISTS
            (SELECT 1 FROM turn_files WHERE file=f.id) ORDER BY f.rowid LIMIT 1) AS draftFile
        FROM threads h
        LEFT JOIN turns last ON last.rowid=(SELECT max(t.rowid) FROM turns t WHERE t.thread=h.id)
        LEFT JOIN turn_work w ON w.turn=last.id
        WHERE NOT EXISTS (SELECT 1 FROM turns t JOIN turn_context c ON c.turn=t.id
          WHERE t.thread=h.id AND c.automatic=${turnKind.consultation})
        AND ($ticket IS NULL OR EXISTS (
          SELECT 1 FROM turns t JOIN turn_context c ON c.turn=t.id
          WHERE t.thread=h.id AND (
            $ticket IN (SELECT value FROM json_each(c.tickets))
            OR t.id=(SELECT json_extract(data,'$.source') FROM tickets WHERE id=$ticket)
            OR EXISTS (SELECT 1 FROM turn_work w, json_each(w.steps) step,
              json_each(step.value,'$.updatedTicketIds') changed
              WHERE w.turn=t.id AND changed.value=$ticket)
          )
        ))
        ORDER BY CASE WHEN $ticket IS NOT NULL THEN (
          SELECT max(t.rowid) FROM turns t JOIN turn_context c ON c.turn=t.id
          WHERE t.thread=h.id AND c.automatic=${turnKind.job} AND json_extract(c.tickets,'$[0]')=$ticket
        ) END DESC, last.rowid DESC, h.rowid DESC
      `,
      )
      .all({ ticket: ticket ?? null, device: device ?? null })
      .map((row) => ({
        thread: String(row.thread),
        ...(row.isPlan && { isPlan: true }),
        ...(row.planThread && row.planThread !== row.thread
          ? { planThread: String(row.planThread) }
          : {}),
        agentId: String(row.agentId),
        project: String(row.project),
        title: String(row.title),
        ...(row.startedAt != null && {
          last: {
            at: Number(row.startedAt),
            status: row.status as Turn["status"],
            preview: String(row.preview ?? "")
              .replace(/^[#*>\s]+/u, "")
              .replaceAll("**", "")
              .trim(),
          },
        }),
        ...(typeof row.draftFile === "string" && {
          draftFile: String(row.draftFile),
        }),
      }));
  }

  // Use turn order for stable paging even when a new message arrives.
  *messages(before?: string) {
    const rows = this.db
      .prepare(
        `
      SELECT t.id,t.thread,t.text,t.reply,c.automatic,c.tickets,w.started_at,
        t.rowid=(SELECT max(u.rowid) FROM turns u WHERE u.thread=t.thread) AS latest
      FROM turns t JOIN turn_context c ON c.turn=t.id JOIN turn_work w ON w.turn=t.id
      WHERE t.rowid < COALESCE((SELECT rowid FROM turns WHERE id=?),9223372036854775807)
      ORDER BY t.rowid DESC`,
      )
      .iterate(before ?? null);
    for (const row of rows) {
      yield {
        id: String(row.id),
        thread: String(row.thread),
        text: this.messageText(row),
        reply: String(row.reply),
        at: Number(row.started_at),
        latest: !!row.latest,
      };
    }
  }

  search(address: ChatAddress, query: string, offset: number) {
    if (offset < 0) throw new Error("Invalid offset");
    const rows = this.db
      .prepare(
        `
      SELECT h.id AS thread,substr(COALESCE(NULLIF(t.text,''),h.title),1,100) AS title,max(t.rowid) AS last
      FROM threads h JOIN turns t ON t.thread=h.id JOIN turn_context ctx ON ctx.turn=t.id
      WHERE h.agent=? AND ctx.project=? AND t.status='complete'
        AND NOT EXISTS (SELECT 1 FROM turns u JOIN turn_context c ON c.turn=u.id WHERE u.thread=h.id AND c.automatic=${turnKind.consultation})
        AND (instr(lower(t.text),lower(?)) OR instr(lower(t.reply),lower(?)))
      GROUP BY h.id ORDER BY last DESC LIMIT 21 OFFSET ?`,
      )
      .all(address.agentId, address.project, query, query, offset);
    return {
      items: rows.slice(0, 20).map(({ thread, title }) => ({ thread, title })),
      next: rows.length > 20 ? offset + 20 : null,
    };
  }

  checkThread({ agentId, thread }: ThreadAddress) {
    if (
      !this.db
        .prepare("SELECT 1 FROM threads WHERE id=? AND agent=?")
        .get(thread, agentId)
    )
      throw new Error("Unknown conversation");
  }

  sentFiles(thread: string, allowed?: string[], provider?: Provider) {
    return this.db
      .prepare(
        `SELECT id,name FROM chat_files WHERE thread=? AND EXISTS(
          SELECT 1 FROM turn_files f JOIN turn_context c ON c.turn=f.turn JOIN turns t ON t.id=f.turn
          WHERE f.file=chat_files.id AND ($provider IS NULL OR t.provider=$provider)
            AND ($allowed IS NULL OR c.project IN (SELECT value FROM json_each($allowed)))
        ) ORDER BY rowid`,
      )
      .all(
        {
          allowed: JSON.stringify(allowed) ?? null,
          provider: provider ?? null,
        },
        thread,
      )
      .map((row) => ({ id: String(row.id), name: String(row.name) }));
  }

  saveReview(turnId: string, review: TurnReview) {
    if (!review.files.length && !review.partial) return;
    this.db
      .prepare("INSERT INTO turn_reviews(turn, summary, payload) VALUES(?,?,?)")
      .run(
        turnId,
        JSON.stringify(summarize(review)),
        deflateRawSync(JSON.stringify(review), { level: 1 }),
      );
  }

  reviewWindow(turnId: string) {
    const row = this.db
      .prepare("SELECT started_at,finished_at FROM turn_work WHERE turn=?")
      .get(turnId);
    if (!row?.finished_at) return;
    return { start: Number(row.started_at), end: Number(row.finished_at) };
  }

  review(address: ThreadAddress, turnId: string): TurnReview {
    this.checkThread(address);
    const row = this.db
      .prepare(
        "SELECT r.payload FROM turns t JOIN turn_context c ON c.turn=t.id LEFT JOIN turn_reviews r ON r.turn=t.id WHERE t.thread=? AND t.id=? AND c.project=?",
      )
      .get(address.thread, turnId, address.project);
    if (row?.payload === null) return { files: [], partial: false };
    if (!(row?.payload instanceof Uint8Array))
      throw new Error("Missing review");
    return JSON.parse(
      inflateRawSync(row.payload, {
        maxOutputLength: 16 * 1024 * 1024,
      }).toString(),
    ) as TurnReview;
  }

  transcript(
    address: ThreadAddress,
    scope?: string,
    device?: string,
  ): ChatView {
    this.checkThread(address);
    const { thread } = address;
    const files = this.db
      .prepare(
        `SELECT f.id,f.name,t.turn FROM chat_files f
          LEFT JOIN turn_files t ON t.file=f.id
          LEFT JOIN upload_devices d ON d.file=f.id
          WHERE f.thread=? AND (t.turn IS NOT NULL OR d.device IS ?) ORDER BY f.rowid`,
      )
      .all(thread, device ?? null);
    const byTurn = new Map<string | null, ChatFile[]>();
    for (const row of files) {
      const turn = row.turn == null ? null : String(row.turn);
      const group = byTurn.get(turn) ?? [];
      group.push({ id: String(row.id), name: String(row.name) });
      byTurn.set(turn, group);
    }
    const turns = this.db
      .prepare(
        `SELECT id,text,reply,status,provider,m.ranges,c.project,c.tickets,c.automatic,w.started_at AS startedAt,w.finished_at AS finishedAt,w.steps,r.summary
         FROM turns LEFT JOIN turn_mentions m ON m.turn=turns.id LEFT JOIN turn_reviews r ON r.turn=turns.id LEFT JOIN turn_work w ON w.turn=turns.id LEFT JOIN turn_context c ON c.turn=turns.id WHERE thread=? AND (? IS NULL OR c.project=?) ORDER BY turns.rowid`,
      )
      .all(thread, scope ?? null, scope ?? null)
      .map((row, index) => ({
        id: String(row.id),
        project: String(row.project),
        text: this.messageText(row),
        ...(typeof row.ranges === "string" && {
          mentions: JSON.parse(row.ranges) as Turn["mentions"],
        }),
        ...(row.automatic === turnKind.manual && { manual: true }),
        ...(index > 0 &&
          row.automatic === turnKind.job && { ticketContinuation: true }),
        reply: String(row.reply),
        ...(row.summary && typeof row.summary === "string"
          ? { review: JSON.parse(row.summary) as ReviewSummary }
          : {}),
        provider: row.provider as Provider,
        status: row.status as Turn["status"],
        startedAt: row.startedAt == null ? null : Number(row.startedAt),
        finishedAt: row.finishedAt == null ? null : Number(row.finishedAt),
        ticketIds: JSON.parse(String(row.tickets ?? "[]")) as number[],
        files: byTurn.get(String(row.id)) ?? [],
        steps: JSON.parse(String(row.steps ?? "[]")) as Turn["steps"],
      }));
    return {
      project: address.project,
      thread,
      turns,
      draftFiles: byTurn.get(null) ?? [],
    };
  }

  updateReply(turn: string, reply: string) {
    return (
      this.db
        .prepare("UPDATE turns SET reply=? WHERE id=? AND status='running'")
        .run(reply, turn).changes !== 0
    );
  }

  session(thread: string, provider: Provider) {
    const row = this.db
      .prepare(
        "SELECT external_id AS id,last_turn AS lastTurn FROM provider_sessions WHERE thread=? AND provider=?",
      )
      .get(thread, provider);
    if (!row) return undefined;
    return {
      id: String(row.id),
      lastTurn: row.lastTurn == null ? null : String(row.lastTurn),
    };
  }

  bindSession(thread: string, provider: Provider, id: string) {
    this.db
      .prepare(
        `INSERT INTO provider_sessions(thread,provider,external_id) VALUES(?,?,?)
      ON CONFLICT(thread,provider) DO UPDATE SET external_id=excluded.external_id,last_turn=NULL
      WHERE external_id<>excluded.external_id`,
      )
      .run(thread, provider, id);
  }

  // The native session saw the tool request, but only Office Bot saw the result.
  officeResult(thread: string, turn: string) {
    return this.db
      .prepare(
        `
      SELECT substr(t.reply,1,5000) AS reply FROM turns t JOIN turn_work w ON w.turn=t.id
      WHERE t.thread=? AND t.id=? AND t.status='complete'
        AND EXISTS(SELECT 1 FROM json_each(w.steps) WHERE json_extract(value,'$.kind') IN ('contact','teamAdded','accessGranted','ticketsUpdated','ticketsDeleted'))
    `,
      )
      .get(thread, turn)?.reply;
  }

  // A failed exchange can still have committed writes. Only forward public
  // receipts from the preceding turn in this folder, never raw tool inputs.
  interruptedActions({ thread, project, id }: SendRequest) {
    const row = this.db
      .prepare(
        `
      SELECT t.status, c.project, w.steps FROM turns t
      JOIN turn_context c ON c.turn=t.id JOIN turn_work w ON w.turn=t.id
      WHERE t.thread=? AND t.id<>? ORDER BY t.rowid DESC LIMIT 1
    `,
      )
      .get(thread, id);
    if (!row || row.status === "complete" || row.project !== project) return;
    const steps = JSON.parse(String(row.steps)) as WorkStep[];
    const actions = steps
      .filter((s) => s.kind === "saved" || s.kind === "toolError")
      .map(({ kind, detail }) => ({ kind, detail }));
    return actions.length ? actions : undefined;
  }

  recentWork({ agentId, project }: ChatAddress) {
    // Limit a colleague's context to the source project and two local
    // calendar days. Never send user messages, commands or file attachments.
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const yesterday = new Date(today);
    yesterday.setDate(yesterday.getDate() - 1);
    const entries = this.db.prepare(`
      SELECT substr(t.reply,1,500) AS summary
      FROM turns t JOIN turn_work w ON w.turn=t.id JOIN threads h ON h.id=t.thread
      JOIN turn_context c ON c.turn=t.id
      WHERE h.agent=? AND c.project=? AND t.status='complete' AND c.automatic<>?
        AND w.finished_at>=? AND w.finished_at<?
      ORDER BY w.finished_at DESC LIMIT 12`);
    const read = (from: number, to: number) =>
      entries
        .all(agentId, project, turnKind.consultation, from, to)
        .map((row) => row.summary);
    return {
      yesterday: read(yesterday.getTime(), today.getTime()),
      today: read(today.getTime(), Date.now() + 1),
    };
  }

  handoff(thread: string, after?: string | null, allowed?: string[]) {
    const rows = this.db
      .prepare(
        `SELECT t.text,t.reply,c.tickets,c.automatic FROM turns t JOIN turn_context c ON c.turn=t.id
      WHERE t.thread=? AND t.status='complete'
      AND ($allowed IS NULL OR c.project IN (SELECT value FROM json_each($allowed)))
      AND t.rowid > COALESCE((SELECT rowid FROM turns WHERE id=?),0) ORDER BY t.rowid DESC LIMIT 20`,
      )
      .all({ allowed: JSON.stringify(allowed) ?? null }, thread, after ?? null);
    let remaining = 32000;
    const history = [];
    for (const row of rows) {
      if (!remaining) break;
      const user = this.messageText(row).slice(-Math.min(4000, remaining));
      remaining -= user.length;
      const reply = remaining
        ? String(row.reply).slice(-Math.min(5000, remaining))
        : "";
      remaining -= reply.length;
      history.push({ user, assistant: reply });
    }
    return history.reverse();
  }

  ticketOutput(ticket: Ticket) {
    return (completedTicketReply(this.db, ticket) ?? ticket.note).slice(
      0,
      8000,
    );
  }

  planningContext(source: string | null, advisor: ChatAddress) {
    if (!source) return [];
    // Only the original planner sees their own discussion up to ticket creation.
    const rows = this.db
      .prepare(
        `
      SELECT t.text, t.reply FROM turns t
        JOIN turns origin ON origin.thread=t.thread
        JOIN threads ON threads.id=t.thread
        JOIN turn_context c ON c.turn=t.id
        JOIN turn_context source ON source.turn=origin.id
        WHERE origin.id=? AND threads.agent=? AND c.project=? AND source.project=c.project
          AND t.status='complete' AND t.rowid<=origin.rowid
        ORDER BY t.rowid DESC LIMIT 6`,
      )
      .all(source, advisor.agentId, advisor.project);
    return rows.reverse().map((row) => ({
      user: String(row.text).slice(-2000),
      assistant: String(row.reply).slice(-2000),
    }));
  }

  // The activity timer and star ledger count only the active part of a turn.
  excludeWaitingTime(turn: string, ms: number) {
    this.db
      .prepare(
        "UPDATE turn_work SET started_at=started_at+? WHERE turn=? AND finished_at IS NULL",
      )
      .run(Math.max(0, ms), turn);
  }

  activity(id: string, step: WorkStep) {
    return (
      this.db
        .prepare(
          `UPDATE turn_work SET steps=json_insert(steps,'$[#]',json(?))
      WHERE turn=? AND finished_at IS NULL AND (json_array_length(steps)<160 OR ?)`,
        )
        .run(
          JSON.stringify({ ...step, id: randomUUID() }),
          id,
          Number(
            Boolean(
              step.kind === "saved" ||
              step.kind === "toolError" ||
              step.desktopAction ||
              step.flowId ||
              step.kind === "ticketsUpdated" ||
              step.kind === "ticketsDeleted",
            ),
          ),
        ).changes !== 0
    );
  }
}
