import type { DatabaseSync } from "node:sqlite";
import {
  catalog,
  dailyLimit,
  hasResult,
  minutesPerStar,
  prices,
  rewards,
  type Goal,
  type Progress,
  type ProgressCommand,
} from "#shared/office/progress";
import { transaction } from "./database";
import { turnKind } from "./conversation-repository";
import { TicketRecords } from "../work/records";

// Store paid prices and earned rewards, so changing the catalogue cannot change old balances.
export class ProgressLedger {
  constructor(private readonly db: DatabaseSync) {}

  earn(goal: Goal) {
    this.db
      .prepare("INSERT OR IGNORE INTO achievements VALUES (?, ?)")
      .run(goal, rewards[goal]);
  }

  // Existing workspaces have durable evidence of these firsts, but no record
  // of whether a human actually opened the result.
  initialize() {
    if (this.db.prepare("SELECT 1 FROM settings WHERE key='first_day'").get())
      return;
    transaction(this.db, () => {
      this.db.exec("INSERT INTO settings VALUES ('first_day','open')");
      if (
        this.db
          .prepare(
            "SELECT 1 FROM turns t JOIN turn_context c ON c.turn=t.id WHERE t.status='complete' AND c.automatic=?",
          )
          .get(turnKind.manual)
      )
        this.earn("chat");
      if (
        this.db
          .prepare(
            "SELECT 1 FROM tickets WHERE json_extract(data,'$.chat.thread') IS NOT NULL AND json_extract(data,'$.approval') IS NULL",
          )
          .get()
      )
        this.earn("delegate");
      if (this.db.prepare("SELECT 1 FROM facts").get()) this.earn("memory");
      if (
        this.db
          .prepare(
            "SELECT 1 FROM workflow_runs WHERE json_extract(data,'$.status')='complete'",
          )
          .get()
      )
        this.earn("automation");
      if (
        this.db
          .prepare(
            `SELECT 1 FROM tickets, json_each(data,'$.questions') q
          WHERE json_extract(q.value,'$.consultation.thread') IS NOT NULL
          AND json_extract(q.value,'$.consultation.escalation') IS NULL
          AND json_extract(q.value,'$.reply') IS NOT NULL`,
          )
          .get()
      )
        this.earn("teamwork");
      this.db.exec(`INSERT INTO work_days
        SELECT date(finished_at/1000,'unixepoch','localtime'),sum(max(0,finished_at-started_at))
        FROM turn_work w JOIN turns t ON t.id=w.turn WHERE t.status='complete' AND finished_at IS NOT NULL
        GROUP BY 1`);
    });
  }

  // Called inside the guarded running -> complete transaction, once per turn.
  recordTime(turn: string) {
    this.db
      .prepare(
        `INSERT INTO work_days
      SELECT date(finished_at/1000,'unixepoch','localtime'), max(0,finished_at-started_at)
      FROM turn_work WHERE turn=?
      ON CONFLICT(day) DO UPDATE SET duration=duration+excluded.duration`,
      )
      .run(turn);
  }

  read(): Progress {
    const goals = this.db.prepare("SELECT * FROM achievements").all();
    const items = this.db.prepare("SELECT * FROM furnishings").all();
    const time = this.db
      .prepare(
        `SELECT coalesce(sum(min(?,cast(duration/? as integer))),0) AS stars,
      coalesce(max(CASE WHEN day=date('now','localtime') THEN duration END),0) AS today
      FROM work_days`,
      )
      .get(dailyLimit, minutesPerStar * 60000)!;
    return {
      balance:
        goals.reduce(
          (sum, row) => sum + Number(row.stars),
          Number(time.stars),
        ) - items.reduce((sum, row) => sum + Number(row.price), 0),
      completed: goals.map((row) => row.goal as Goal),
      owned: catalog.filter((item) => items.some((row) => row.item === item)),
      placed: catalog.filter((item) =>
        items.some((row) => row.item === item && row.placed),
      ),
      todayMinutes: Math.floor(Number(time.today) / 60000),
      dismissed:
        this.db
          .prepare("SELECT value FROM settings WHERE key='first_day'")
          .get()?.value === "dismissed",
    };
  }

  change(command: ProgressCommand) {
    transaction(this.db, () => {
      if (command.type === "dismiss") {
        this.db.exec(
          "UPDATE settings SET value='dismissed' WHERE key='first_day'",
        );
        return;
      }
      if (command.type === "viewResult") {
        const ticket = new TicketRecords(this.db).get(command.ticketId);
        if (!hasResult(ticket)) throw new Error("Result unavailable");
        this.earn("result");
        return;
      }
      const { item } = command;
      if (!catalog.includes(item)) throw new Error("Unknown decoration");
      if (command.type === "buy") {
        const { owned, balance } = this.read();
        if (owned.includes(item)) return;
        if (balance < prices[item]) throw new Error("Not enough stars");
        this.db
          .prepare("INSERT INTO furnishings VALUES(?,?,1)")
          .run(item, prices[item]);
        return;
      }
      if (command.type !== "place" && command.type !== "store")
        throw new Error("Invalid action");
      const update = this.db.prepare(
        "UPDATE furnishings SET placed=? WHERE item=?",
      );
      if (!update.run(Number(command.type === "place"), item).changes)
        throw new Error("Item not owned");
    });
  }
}
