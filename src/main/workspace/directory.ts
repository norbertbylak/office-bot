import { randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { join } from "node:path";
import {
  nameIssue,
  type Directory,
  type WorkspaceChange,
} from "#shared/workspace/directory";
import { openVersionedDatabase, transaction } from "../db/database";

export class WorkspaceDirectory {
  private readonly db: DatabaseSync;

  constructor(readonly root: string) {
    this.db = openVersionedDatabase(join(root, "directory.sqlite"), 1, (db) => {
      db.exec(`
      CREATE TABLE IF NOT EXISTS app_settings(key TEXT PRIMARY KEY,value INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS workspaces (
        id TEXT PRIMARY KEY, name TEXT NOT NULL, selected INTEGER NOT NULL DEFAULT 0
      );
      CREATE UNIQUE INDEX IF NOT EXISTS one_selected ON workspaces(selected) WHERE selected=1;
      INSERT INTO workspaces SELECT 'home','My office',1 WHERE NOT EXISTS (SELECT 1 FROM workspaces);
    `);
    });
  }

  get setupComplete() {
    return (
      this.db
        .prepare("SELECT value FROM app_settings WHERE key='setup_complete'")
        .get()?.value === 1
    );
  }

  set setupComplete(done: boolean) {
    this.db
      .prepare(
        "INSERT OR REPLACE INTO app_settings VALUES ('setup_complete',?)",
      )
      .run(Number(done));
  }

  read(): Directory {
    const rows = this.db
      .prepare("SELECT id,name,selected FROM workspaces ORDER BY rowid")
      .all();
    const entries = rows.map((row) => ({
      id: String(row.id),
      name: String(row.name),
    }));
    const current = entries[rows.findIndex((row) => row.selected === 1)];
    if (!current) throw new Error("Missing active workspace");
    return { current, entries };
  }

  change(
    command: WorkspaceChange,
    prepare: (id: string) => void,
    select = true,
  ): Directory {
    return transaction(this.db, () => {
      const directory = this.read();
      let id: string;
      if (command.type === "switch") {
        if (!directory.entries.some((entry) => entry.id === command.id))
          throw new Error("Unknown workspace");
        id = command.id;
      } else {
        if (
          typeof command.name !== "string" ||
          nameIssue(directory, command.name, command.type === "rename")
        )
          throw new Error("Invalid workspace name");
        const name = command.name.trim();
        if (command.type === "rename") {
          this.db
            .prepare("UPDATE workspaces SET name=? WHERE selected=1")
            .run(name);
          return this.read();
        }
        if (command.type !== "create")
          throw new Error("Unknown workspace command");
        id = randomUUID();
        this.db
          .prepare("INSERT INTO workspaces (id,name) VALUES (?,?)")
          .run(id, name);
      }
      prepare(id);
      if (!select) {
        const { entries } = this.read();
        return { entries, current: entries.find((entry) => entry.id === id)! };
      }
      this.db.exec("UPDATE workspaces SET selected=0 WHERE selected=1");
      this.db.prepare("UPDATE workspaces SET selected=1 WHERE id=?").run(id);
      return this.read();
    });
  }

  removeCurrent(id: string, prepare: (id: string) => void): Directory {
    return transaction(this.db, () => {
      const { current, entries } = this.read();
      if (current.id !== id) throw new Error("Stale workspace");
      const other = entries.find((entry) => entry.id !== id);
      const next = other?.id ?? randomUUID();
      prepare(next);
      this.db.prepare("DELETE FROM workspaces WHERE id=?").run(id);
      if (other)
        this.db
          .prepare("UPDATE workspaces SET selected=1 WHERE id=?")
          .run(next);
      else
        this.db
          .prepare("INSERT INTO workspaces VALUES (?,'My office',1)")
          .run(next);
      return this.read();
    });
  }

  close() {
    this.db.close();
  }
}
