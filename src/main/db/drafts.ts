import type { DatabaseSync } from "node:sqlite";
import type { DraftKey, Drafts } from "#shared/workspace/drafts";

export function readDrafts(db: DatabaseSync): Drafts {
  return Object.fromEntries(
    db
      .prepare("SELECT key,value FROM drafts")
      .all()
      .map((row) => [
        String(row.key),
        JSON.parse(String(row.value)) as unknown,
      ]),
  ) as Drafts;
}

export function saveDraft(
  db: DatabaseSync,
  key: DraftKey,
  value: Drafts[DraftKey] | null,
) {
  if (
    typeof key !== "string" ||
    key.length > 256 ||
    !/^(chat|ticket|comment|answer|workflow):.+$/.test(key)
  )
    throw new Error("Invalid draft key");
  if (value === null) {
    db.prepare("DELETE FROM drafts WHERE key=?").run(key);
    return;
  }
  const data = JSON.stringify(value);
  if (typeof value !== "object" || data.length > 1_000_000)
    throw new Error("Invalid draft");
  const thread = key.startsWith("chat:") ? key.slice(5) : null;
  db.prepare(
    "INSERT INTO drafts(key,thread,value) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
  ).run(key, thread, data);
  if (key.startsWith("answer:")) {
    db.prepare(
      `
      DELETE FROM ticket_files WHERE draft=? AND id NOT IN
      (SELECT json_extract(value,'$.id') FROM json_each(?, '$.uploads'))
    `,
    ).run(key, data);
  }
}
