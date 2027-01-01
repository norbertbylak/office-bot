import { basename } from "node:path";
import { open } from "node:fs/promises";
import type { DatabaseSync } from "node:sqlite";
import { fileKey, saveDraft } from "./drafts";
import { constants } from "node:fs";
import type { Drafts, FileDraftKey } from "#shared/workspace/drafts";
import type { Revision } from "#shared/work/revision";
import type { ThreadAddress } from "#shared/workspace/locations";
import type { Ticket, TicketFile } from "#shared/work/tickets";
import { transaction } from "./database";

export const maxBatchBytes = 32 * 1024 * 1024;

export async function stageTicketFiles(
  db: DatabaseSync,
  key: FileDraftKey,
  draft: Drafts[FileDraftKey],
  paths: string[],
) {
  return stageUploads(
    db,
    key,
    draft,
    await readSelection(paths, maxBatchBytes),
  );
}

export async function readSelection(paths: string[], limit: number) {
  const selection: { name: string; content: Buffer }[] = [];
  let remaining = limit;
  for (const path of paths) {
    const handle = await open(path, constants.O_RDONLY | constants.O_NONBLOCK);
    try {
      const info = await handle.stat();
      if (!info.isFile() || info.size > remaining)
        throw new Error("Invalid file selection");
      const content = Buffer.alloc(info.size);
      let offset = 0;
      while (offset < content.length) {
        const { bytesRead } = await handle.read(
          content,
          offset,
          content.length - offset,
          offset,
        );
        if (!bytesRead) throw new Error("File changed during import");
        offset += bytesRead;
      }
      remaining -= content.length;
      selection.push({ name: basename(path), content });
    } finally {
      await handle.close();
    }
  }
  return selection;
}

export function stageUploads(
  db: DatabaseSync,
  key: FileDraftKey,
  draft: Drafts[FileDraftKey],
  selection: { name: string; content: Buffer }[],
  device?: string,
) {
  key = fileKey(key, device);
  return transaction(db, () => {
    const existing = db
      .prepare("SELECT value FROM drafts WHERE key=?")
      .get(key);
    const saved = existing
      ? (JSON.parse(String(existing.value)) as Drafts[typeof key])
      : draft;
    if (!existing) saveDraft(db, key, saved);
    const insert = db.prepare(
      "INSERT INTO ticket_files(draft,name,content) VALUES (?,?,?)",
    );
    const files = selection.map(({ name, content }) => ({
      id: Number(insert.run(key, name, content).lastInsertRowid),
      name,
    }));
    saveDraft(db, key, {
      ...saved,
      uploads: [...(saved.uploads ?? []), ...files],
    });
    return files;
  });
}

export function commitTicketFiles(
  db: DatabaseSync,
  ticket: number,
  current: Revision | undefined,
  selection: { key: string; ids: number[] },
  device?: string,
): TicketFile[] {
  const { key, ids } = selection;
  if (
    current
      ? key !== `ticket:${current.id}:${current.version}`
      : key !== "ticket:new" && key !== "ticket:guide"
  )
    throw new Error("Wrong ticket draft");
  return moveDraftFiles(db, ticket, fileKey(key as FileDraftKey, device), ids);
}

export function moveDraftFiles(
  db: DatabaseSync,
  ticket: number,
  key: string,
  ids: number[],
): TicketFile[] {
  if (!Array.isArray(ids) || !ids.every(Number.isSafeInteger))
    throw new Error("Invalid file selection");
  const move = db.prepare(
    "UPDATE ticket_files SET draft=NULL,ticket=? WHERE draft=? AND id=? RETURNING name",
  );
  return ids.map((id) => {
    const row = move.get(ticket, key, id);
    if (!row) throw new Error("Missing draft file");
    return { id, name: String(row.name) };
  });
}

// Fetch one file at a time and only for the conversation that asked for it.
export function materialSources(
  db: DatabaseSync,
  ticket: Ticket,
  request: ThreadAddress,
) {
  const question = ticket.questions?.at(-1);
  const files = question?.reply?.files;
  if (
    question?.agentId !== request.agentId ||
    ticket.materialsForThread !== request.thread ||
    !files?.length
  )
    throw new Error("Invalid material request");
  const read = db.prepare(
    "SELECT content FROM ticket_files WHERE ticket=? AND id=?",
  );
  return files.map((file) => ({
    name: file.name,
    read: () => {
      const bytes = read.get(ticket.id, file.id)?.content;
      if (!(bytes instanceof Uint8Array)) throw new Error("Missing material");
      return bytes;
    },
  }));
}

// Called inside the same transaction as the command receipt and ticket update.
export function insertTicketFiles(
  db: DatabaseSync,
  ticket: number,
  uploads: { name: string; content: Buffer }[],
): TicketFile[] {
  const insert = db.prepare(
    "INSERT INTO ticket_files(ticket,name,content) VALUES (?,?,?)",
  );
  return uploads.map(({ name, content }) => ({
    id: Number(insert.run(ticket, name, content).lastInsertRowid),
    name,
  }));
}
