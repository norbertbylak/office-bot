import { rm } from "node:fs/promises";
import { hash } from "node:crypto";
import { id } from "@office-bot/shared";
import { join } from "node:path";
import { chatTopic, type WorkspaceBridge } from "#shared/workspace/bridge";
import { reviewCommits } from "../review/commits";
import { ticketCheckout } from "./ticket-worktree";
import { officeActivity } from "../db/office-activity";
import { listSharedFiles, previewSharedFile } from "./shared-files";
import type { WorkspaceRuntime } from "./host";

export function commandContext(
  device: string,
  requestId: string,
  payload: unknown,
) {
  return {
    device,
    receipt: {
      id: device + "/" + id.parse(requestId),
      digest: hash("sha256", JSON.stringify(payload)),
    },
  };
}

export type Operations = Omit<WorkspaceBridge, "onChange" | "onProviderUsage">;
export type Execute<K extends keyof Operations> = (
  runtime: WorkspaceRuntime & { device?: string },
  ...args: Parameters<Operations[K]>
) => Awaited<ReturnType<Operations[K]>> | ReturnType<Operations[K]>;
export function registerOperations(
  scoped: <K extends keyof Operations>(key: K, execute: Execute<K>) => void,
) {
  scoped(
    "removeFile",
    async ({ store, dataDir, changed, device }, address, id) => {
      if (device && !store.ownsUpload(id, device))
        throw new Error("Unknown draft attachment");
      if (!/^[a-f0-9-]{36}$/.test(id) || !store.removeDraftFile(address, id))
        throw new Error("Unknown draft attachment");
      changed(chatTopic(address.agentId), "history");
      await rm(join(dataDir, "attachments", id), {
        recursive: true,
        force: true,
      });
    },
  );
  scoped("office", ({ store }) => store.office());
  scoped("officeActivity", ({ store }) => officeActivity(store.db));
  scoped("progress", ({ store }) => store.progress.read());
  scoped("changeProgress", ({ store, changed }, command) => {
    store.progress.change(command);
    changed("progress");
  });
  scoped("workBoard", ({ store }) => store.work.board());
  scoped("changeWork", ({ dispatcher, device }, command, requestId) =>
    dispatcher.change(
      command,
      device ? commandContext(device, requestId, command) : undefined,
    ),
  );
  scoped("changeOffice", ({ store, changed }, command) => {
    const office = store.change(command);
    changed("team");
    return office;
  });
  scoped("accessRequests", ({ service }) => service.requests.list());
  scoped("decideAccess", ({ service }, id, decision) =>
    service.requests.decide(id, decision),
  );
  scoped("selectLocation", ({ store, changed }, address, location) => {
    const locations = store.selectLocation(address, location);
    changed(chatTopic(address.agentId), "history");
    return locations;
  });
  scoped("changeAccess", ({ store, changed }, command) => {
    const locations = store.access.change(command);
    for (const { agent } of store.office().assignments)
      changed(chatTopic(agent.id));
    return locations;
  });
  scoped("sharedFiles", ({ dataDir }) => listSharedFiles(dataDir));
  scoped("previewSharedFile", ({ dataDir }, path) =>
    previewSharedFile(dataDir, path),
  );
  scoped("review", async ({ store, dataDir }, address, turnId) => {
    const review = store.conversations.review(address, turnId);
    const window = store.conversations.reviewWindow(turnId);
    if (!window || !store.access.canUse(address)) return review;
    try {
      const { directory } = store.access.workspace(dataDir, address);
      const ticket = store.work.tickets.forWorkerThread(
        address.thread,
        address.project,
      );
      const tree =
        ticket &&
        (await ticketCheckout(dataDir, address.project, ticket.id, false));
      const commits = await reviewCommits(
        tree?.directory ?? directory,
        review,
        window.start,
        window.end,
      );
      return { ...review, commits };
    } catch {
      return review;
    }
  });
  scoped("history", ({ store, device }, ticket) =>
    store.conversations.history(ticket, device),
  );
  scoped("chat", ({ store, device }, agentId, thread) => {
    return store.chat(
      { agentId, project: store.access.current(agentId) },
      thread,
      device,
    );
  });
  scoped("memories", ({ store }, address) => store.memories(address));
  scoped("newChat", ({ store }, address) => store.newChat(address));
  scoped("retryMessage", ({ service }, address, turnId, confirmed) =>
    service.retryMessage(address, turnId, confirmed),
  );
  scoped("sendMessage", ({ service, store, device }, request) => {
    if (
      device &&
      request.fileIds?.some((file) => !store.ownsUpload(file, device))
    )
      throw new Error("Unknown draft attachment");
    service.sendMessage(request);
  });
  scoped("stop", ({ service }, address, id) => service.stop(address, id));
  scoped("updateMemory", ({ store, changed }, address, id, text) => {
    store.updateMemory(address, id, text);
    changed("memory");
  });
}
