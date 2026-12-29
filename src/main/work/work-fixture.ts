import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setImmediate } from "node:timers/promises";
import { expect, onTestFinished, vi } from "vitest";
import type { TicketDraft } from "#shared/work/tickets";
import type { FlowDraft } from "#shared/work/workflows";
import { privateSpace } from "#shared/workspace/locations";
import { ChatService } from "../chat/chat-service";
import { WorkspaceStore } from "../db/workspace-store";
import type { ChatProvider } from "../providers/contract";
import { Dispatcher } from "./dispatcher";

export const task: TicketDraft = {
  title: "Release",
  description: "Check the artifact",
  agentId: "dev",
  status: "todo",
};
export const flow: FlowDraft = {
  name: "Daily",
  schedule: "interval",
  minutes: 5,
  time: "09:00",
  steps: [
    { agentId: "lead", prompt: "Prepare", approval: true },
    { agentId: "dev", prompt: "Check", approval: false },
  ],
};
export const answer = { reply: "Prepared", memories: [] };
export const address = { agentId: "lead", project: privateSpace("lead") };

export function setup() {
  const dir = mkdtempSync(join(tmpdir(), "work-"));
  const path = join(dir, "test.db");
  const store = new WorkspaceStore(path);
  onTestFinished(() => {
    if (store.db.isOpen) store.db.close();
    rmSync(dir, { recursive: true, force: true });
  });
  store.open({
    teams: ["one"],
    assignments: ["lead", "dev"].map((id, slot) => ({
      agent: { id, name: id },
      teamId: "one",
      slot,
      bay: 0,
      avatarIndex: slot,
    })),
  });
  const provider = vi
    .fn<ChatProvider["sendMessage"]>()
    .mockResolvedValue(answer);
  let change = Promise.withResolvers<void>();
  function notify() {
    change.resolve();
    change = Promise.withResolvers<void>();
  }
  const changed = vi.fn(notify);
  const chat = new ChatService(store, dir, changed, () => ({
    sendMessage: provider,
  }));
  const check = vi
    .fn<() => Promise<"merge" | "review">>()
    .mockResolvedValue("review");
  const dispatch = new Dispatcher(chat, notify, check);
  async function idle() {
    // A synchronous condition can finish before the dispatcher queues its
    // next step. Let that promise chain settle before checking for idle.
    for (;;) {
      await setImmediate();
      if (!chat.hasActiveRuns) return;
      await change.promise;
    }
  }
  async function pending() {
    while (chat.hasActiveRuns && !chat.requests.list().length)
      await change.promise;
    const requests = chat.requests.list();
    expect(requests).toHaveLength(1);
    return requests[0]!;
  }
  return {
    store,
    work: store.work,
    chat,
    dispatch,
    provider,
    changed,
    check,
    idle,
    pending,
    path,
  };
}
