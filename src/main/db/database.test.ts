import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { expect, it, onTestFinished } from "vitest";
import { openDatabase } from "./database";

it.each([
  [999, "Unsupported workspace database version"],
  [7, "malformed JSON"],
] as const)(
  "leaves schema %i and running turns intact on failed open",
  (version, reason) => {
    const dir = mkdtempSync(join(tmpdir(), "migration-"));
    onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
    const path = join(dir, "workspace.sqlite");
    const db = openDatabase(path);
    db.exec(`
    PRAGMA journal_mode=DELETE;
    INSERT INTO threads(id,project,agent) VALUES('t','p','a');
    INSERT INTO turns(id,thread,text,provider,status) VALUES('r','t','msg','codex','running');
    DROP TABLE work_days;
    DROP INDEX tickets_stage;
    DROP INDEX report_queue;
    INSERT INTO tickets(data) VALUES('invalid');
    PRAGMA user_version=${version};
  `);
    db.close();

    const before = readFileSync(path);
    expect(() => openDatabase(path)).toThrow(reason);
    expect(readFileSync(path).equals(before)).toBe(true);
    const reopened = new DatabaseSync(path, { readOnly: true });
    try {
      expect(reopened.prepare("SELECT status FROM turns").get()?.status).toBe(
        "running",
      );
    } finally {
      reopened.close();
    }
  },
);
