import type { DatabaseSync } from "node:sqlite";
import { chatLimits, type SendRequest } from "#shared/chat/conversation";
import type { NewFact, Memory } from "#shared/chat/memory";
import {
  privateSpace,
  computerSpace,
  type ChatAddress,
} from "#shared/workspace/locations";

function memoryText(value: string) {
  return value.length <= chatLimits.memory ? value.trim() : "";
}

export class MemoryRepository {
  constructor(private readonly db: DatabaseSync) {}
  memories(address: ChatAddress): Memory[] {
    return this.db
      .prepare(
        `SELECT f.id,f.text,CASE WHEN agent='' THEN 'project' ELSE 'agent' END AS scope,t.text AS source
      FROM facts f JOIN turns t ON t.id=f.source_id WHERE project=? AND agent IN ('',?) ORDER BY f.id DESC`,
      )
      .all(address.project, address.agentId)
      .map((row) => ({
        id: Number(row.id),
        text: String(row.text),
        scope: row.scope === "project" ? "project" : "agent",
        source: String(row.source),
      }));
  }

  recall({ project, agentId }: ChatAddress, query: string): string[] {
    const tokens = query.match(/[\p{L}\p{N}]+/gu)?.slice(0, 24) ?? [];
    const ranked = tokens.length
      ? this.db
          .prepare(
            `SELECT f.text FROM fact_search s JOIN facts f ON f.id=s.rowid
      WHERE fact_search MATCH ? AND f.project=? AND f.agent IN ('',?) ORDER BY rank LIMIT 8`,
          )
          .all(
            tokens.map((token) => '"' + token + '"').join(" OR "),
            project,
            agentId,
          )
      : [];
    const recent = this.db
      .prepare(
        "SELECT text FROM facts WHERE project=? AND agent IN ('',?) ORDER BY id DESC LIMIT 8",
      )
      .all(project, agentId);
    return [
      ...new Set([...ranked, ...recent].map((row) => String(row.text))),
    ].slice(0, 12);
  }

  updateMemory(address: ChatAddress, id: number, text: string | null) {
    const owner = [id, address.project, address.agentId] as const;
    if (text === null)
      this.db
        .prepare(
          "DELETE FROM facts WHERE id=? AND project=? AND agent IN ('',?)",
        )
        .run(...owner);
    else {
      const value = memoryText(text);
      if (!value) throw new Error("Invalid memory");
      this.db
        .prepare(
          "UPDATE facts SET text=? WHERE id=? AND project=? AND agent IN ('',?)",
        )
        .run(value, ...owner);
    }
  }

  save(request: SendRequest, memories: NewFact[]) {
    if (!memories.length) return false;
    let saved = false;
    const { project, agentId, id } = request;
    const shared =
      project !== privateSpace(agentId) && project !== computerSpace(agentId);
    const add = this.db.prepare(
      "INSERT OR IGNORE INTO facts(project,agent,text,source_id) VALUES (?,?,?,?)",
    );
    for (const { scope, text } of memories.slice(0, chatLimits.factsPerTurn)) {
      const value = memoryText(text);
      if (!value) continue;
      const owner = shared && scope === "project" ? "" : agentId;
      if (add.run(project, owner, value, id).changes) saved = true;
    }
    return saved;
  }
}
