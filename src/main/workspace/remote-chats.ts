import type { ChatMatch } from "@office-bot/shared";
import { projectAccess } from "#shared/workspace/locations";
import type { WorkspaceStore } from "../db/workspace-store";

export function visibleChats(store: WorkspaceStore, ticket?: number) {
  const locations = store.locations();
  const agents = new Map(
    store.office().assignments.map(({ agent }) => [agent.id, agent.name]),
  );
  return store.conversations.history(ticket).flatMap((chat) => {
    const name = agents.get(chat.agentId);
    if (!chat.last || !name || projectAccess(locations, chat) === "none")
      return [];
    return [{ ...chat, name, last: chat.last }];
  });
}

function snippet(text: string, index: number, length: number) {
  const start = Math.max(0, index - 42);
  const end = index + length + 85;
  return (
    (start ? "…" : "") +
    text.slice(start, end).replace(/\s+/gu, " ").trim() +
    (end < text.length ? "…" : "")
  );
}

export function searchChats(
  store: WorkspaceStore,
  query: string,
  before?: string,
) {
  const chats = new Map(visibleChats(store).map((chat) => [chat.thread, chat]));
  const needle = query.toLowerCase();
  const matches: ChatMatch[] = [];
  for (const turn of store.conversations.messages(before)) {
    const chat = chats.get(turn.thread);
    if (!chat) continue;
    const { thread, agentId, title, name } = chat;
    const reply = turn.reply.toLowerCase().indexOf(needle);
    const message = turn.text.toLowerCase().indexOf(needle);
    // Title and agent matches contribute one result per thread.
    if (
      reply < 0 &&
      message < 0 &&
      !(
        turn.latest &&
        (title.toLowerCase().includes(needle) ||
          name.toLowerCase().includes(needle))
      )
    )
      continue;
    if (matches.length === 30) return { matches, more: true };
    const agent = reply >= 0 || (message < 0 && !!turn.reply);
    matches.push({
      id: turn.id,
      thread,
      agentId,
      title,
      at: turn.at,
      author: agent ? "agent" : "user",
      snippet:
        snippet(
          agent ? turn.reply : turn.text,
          Math.max(0, agent ? reply : message),
          needle.length,
        ) || title,
    });
  }
  return { matches, more: false };
}
