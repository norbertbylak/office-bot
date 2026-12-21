import { listSharedFiles, previewSharedFile } from "../workspace/shared-files";
import { page, type Operation, type Session } from "./session";
import { ownerGuidance } from "#shared/work/guidance";
import type { Memory } from "#shared/chat/memory";

type KnowledgeTool = Operation<
  | "search_guidance"
  | "search_memory"
  | "edit_memory"
  | "search_history"
  | "read_chat"
  | "read_review"
  | "list_shared"
  | "read_shared"
>;

export class KnowledgeTools {
  private readonly seen = new Map<number, Memory>();
  async execute(
    tool: KnowledgeTool,
    { store, request, dataDir, confirm, changed }: Session,
  ) {
    const { conversations, memory } = store;
    if (tool.name === "list_shared") return listSharedFiles(dataDir);
    if (tool.name === "read_shared") {
      const preview = await previewSharedFile(dataDir, tool.path);
      if (preview.kind === "text" || preview.kind === "markdown")
        return {
          text: preview.content.slice(0, 24000),
          truncated: preview.content.length > 24000,
        };
      return { kind: preview.kind };
    }
    if (tool.name === "search_guidance") {
      const term = tool.query.trim().toLowerCase();
      const tickets = store.work.tickets
        .list()
        .filter((ticket) => ticket.project === request.project);
      const notes = ownerGuidance(tickets).filter((note) =>
        [note.key, note.question, note.text].some((value) =>
          value?.toLowerCase().includes(term),
        ),
      );
      return page(notes, tool.offset, 8);
    }
    if (tool.name === "search_memory") {
      const matches = memory
        .memories(request)
        .filter((m) => m.text.toLowerCase().includes(tool.query.toLowerCase()));
      const result = page(matches, tool.offset);
      const items = result.items.map((m) => {
        this.seen.set(m.id, m);
        return { id: m.id, text: m.text, scope: m.scope };
      });
      return { ...result, items };
    }
    if (tool.name === "edit_memory") {
      const previous = this.seen.get(tool.id);
      if (!previous) throw new Error("Read memory before editing");
      if (tool.text === null) await confirm("removeMemory", previous.text);
      const current = memory.memories(request).find((m) => m.id === tool.id);
      if (!current || current.text !== previous.text)
        throw new Error("Memory changed");
      store.updateMemory(request, tool.id, tool.text);
      this.seen.delete(tool.id);
      changed("memory");
      return { id: tool.id, text: tool.text };
    }
    if (tool.name === "search_history")
      return conversations.search(request, tool.query, tool.offset);
    const address = {
      agentId: request.agentId,
      project: request.project,
      thread: tool.thread,
    };
    if (!conversations.history().some((row) => row.thread === tool.thread))
      throw new Error("Unavailable history");
    if (tool.name === "read_review") {
      const review = conversations.review(address, tool.turnId);
      if (!review.files.length && !review.partial)
        return { available: false, files: [], next: null };
      const data = JSON.stringify(review.files);
      if (tool.offset < 0) throw new Error("Invalid offset");
      return {
        partial: review.partial,
        fragment: data.slice(tool.offset, tool.offset + 24000),
        next: data.length > tool.offset + 24000 ? tool.offset + 24000 : null,
      };
    }
    const turns = conversations
      .transcript(address, request.project)
      .turns.filter((turn) => turn.status !== "running")
      .reverse();
    const result = page(turns, tool.offset, 5);
    return {
      ...result,
      items: result.items.map(({ id, text, reply, review, status }) => ({
        id,
        text: text.slice(0, 2000),
        reply: reply.slice(0, 6000),
        review,
        status,
        truncated: text.length > 2000 || reply.length > 6000,
      })),
    };
  }
}
