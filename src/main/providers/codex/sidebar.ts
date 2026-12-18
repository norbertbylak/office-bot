import { setTimeout as delay } from "node:timers/promises";
import { fields } from "../cli/provider-process";
import type { codexRpc } from "./rpc";

type Request = ReturnType<typeof codexRpc>["request"];
const name = "OfficeBot";

async function findOrCreateSection(request: Request) {
  let cursor: string | undefined;
  do {
    const page = await request("threadSection/list", { cursor });
    if (!Array.isArray(page.data)) return;
    const match = page.data
      .map(fields)
      .find((section) => section.name === name);
    if (match) return match.id;
    cursor = typeof page.nextCursor === "string" ? page.nextCursor : undefined;
  } while (cursor);

  const created = await request("threadSection/create", { name });
  return fields(created.section).id;
}

// Concurrent agents share the lookup, but later chats respect section changes.
let pendingSection: Promise<unknown> | undefined;

async function moveThread(request: Request, threadId: string) {
  pendingSection ??= findOrCreateSection(request).finally(() => {
    pendingSection = undefined;
  });
  const sectionId = await pendingSection;
  if (typeof sectionId === "string" && sectionId)
    await request("thread/section/move", { threadId, sectionId });
}

export async function groupNewThread(request: Request, threadId: string) {
  // A slow or older CLI must never invalidate a completed turn. The RPC
  // router handles late replies independently of subsequent turns.
  try {
    await Promise.race([
      moveThread(request, threadId),
      delay(1000, undefined, { ref: false }),
    ]);
  } catch {
    // Sections are optional on older Codex builds.
  }
}
