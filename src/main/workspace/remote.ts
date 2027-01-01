import { applyTicket, previewTicket, readTickets } from "./remote-tickets";
import { readDrafts, fileKey, saveDraft } from "../db/drafts";
import type { FileDraftKey } from "#shared/workspace/drafts";
import { realpathSync } from "node:fs";
import { basename } from "node:path";
import {
  computerSpace,
  levels,
  privateSpace,
} from "#shared/workspace/locations";
import { chatTopic } from "#shared/workspace/bridge";
import { indexChatTickets, updatedTicketIds } from "#shared/chat/ticketLinks";
import { retryMode } from "#shared/chat/conversation";
import { manage, managementView, type HostActions } from "./management";
import { hash } from "node:crypto";
import { OfficeServer, type LocalRoute } from "@office-bot/host";
import {
  z,
  pushToken,
  conversation,
  id,
  message,
  maxUploadBytes,
  readChat,
  chatSearch,
  RemoteError,
  officeRequest,
  stop,
  summary,
  type Control,
  type Device,
  type Operation,
} from "@office-bot/shared";
import { visibleInProject, pendingQuestion } from "#shared/work/tickets";
import { isProvider } from "#shared/chat/providers";
import { providerAccounts } from "../providers/accounts";
import { receiveFiles, previewUpload } from "./remote-files";
import { visibleChats, searchChats } from "./remote-chats";
import { importFiles } from "./chat-files";
import {
  registerOperations,
  type Execute,
  type Operations,
} from "./operations";
import { removeAgent, type WorkspaceHost, type WorkspaceRuntime } from "./host";

const accepted = { accepted: true };
const desktop = new Map<
  string,
  (runtime: WorkspaceRuntime & { device: string }, args: unknown[]) => unknown
>();
registerOperations(<K extends keyof Operations>(name: K, run: Execute<K>) => {
  desktop.set(name, (runtime, args) =>
    run(runtime, ...(args as Parameters<Operations[K]>)),
  );
});

function location(agentId: string, project: string) {
  const id = hash("sha256", project);
  if (project === privateSpace(agentId)) return { id, kind: "private" };
  if (project === computerSpace(agentId)) return { id, kind: "computer" };
  return { id, kind: "project", name: basename(project) };
}

function threadAddress(
  { store }: WorkspaceRuntime,
  agentId: string,
  thread: string,
) {
  const location = store.access.threadProject(agentId, thread);
  if (
    location.projectUnavailable ||
    !store.conversations
      .history()
      .some((row) => row.thread === thread && row.agentId === agentId)
  )
    throw new RemoteError("denied");
  return { agentId, thread, project: location.project };
}

async function send(
  runtime: WorkspaceRuntime,
  input: unknown,
  authorize: () => void,
  canManage: () => boolean,
) {
  const { store, service, dataDir } = runtime;
  const request = message.parse(input);
  const { agentId, thread, id, text, file } = request;
  const digest = hash("sha256", JSON.stringify(request));
  function recorded() {
    const row = store.db
      .prepare("SELECT digest FROM accepted_commands WHERE id=?")
      .get("turn/" + id);
    if (row && row.digest !== digest) throw new RemoteError("conflict");
    return !!row;
  }
  if (recorded()) return accepted;
  const address = threadAddress(runtime, agentId, thread);
  if (location(agentId, address.project).id !== request.locationId)
    throw new RemoteError("conflict");
  const deliver = (fileIds: string[]) => {
    authorize();
    if (
      request.ticketIds &&
      store.work
        .attached(request.ticketIds)
        .some((ticket) => !visibleInProject(ticket, address.project))
    )
      throw new RemoteError("project");
    service.sendMessage(
      {
        ...address,
        id,
        text,
        fileIds,
        ...(request.ticketIds && { ticketIds: request.ticketIds }),
        mentions: request.mentions,
      },
      undefined,
      undefined,
      { digest, canManage },
    );
  };
  const attachments = [...(file ? [file] : []), ...(request.files ?? [])];
  if (
    attachments.reduce((n, f) => n + Buffer.byteLength(f.data, "base64"), 0) >
    maxUploadBytes
  )
    throw new RemoteError("limit");
  if (!attachments.length) {
    deliver([]);
    return accepted;
  }
  await importFiles(
    dataDir,
    attachments.map((item) => ({
      name: item.name,
      read: () => Buffer.from(item.data, "base64"),
    })),
    (files) => {
      authorize();
      store.addDraftFiles(address, files);
      try {
        deliver(files.map((item) => item.id));
      } catch (error) {
        for (const item of files) store.removeDraftFile(address, item.id);
        throw error;
      }
    },
  ).catch((error: unknown) => {
    // A simultaneous retry may have committed while the file was being copied.
    if (!recorded()) throw error;
  });
  return accepted;
}

export function serveOffice(
  host: WorkspaceHost,
  origin: string | LocalRoute,
  projects: readonly string[] = [],
  local?: HostActions,
) {
  const controller = new AbortController();
  const accounts = providerAccounts(controller.signal);
  const server: OfficeServer = new OfficeServer(
    host.directory.root,
    origin,
    execute,
  );
  const pending = new Map<string, Map<string, number>>();
  function waiting(workspace: string) {
    const questions = new Map<string, number>();
    for (const ticket of host.runtime(workspace).store.work.tickets.list()) {
      const question = pendingQuestion(ticket);
      if (question) questions.set(ticket.id + "/" + question.id, ticket.id);
    }
    return questions;
  }
  for (const entry of host.directory.read().entries) {
    if (server.devices.recipients(entry.id).length)
      pending.set(entry.id, waiting(entry.id));
  }
  const unsubscribe = host.subscribe((workspace, ...topics) => {
    server.publish({ workspace, topics });
    if (!topics.includes("board")) return;
    const tokens = server.devices.recipients(workspace);
    if (!tokens.length) return;
    const previous = pending.get(workspace);
    const current = waiting(workspace);
    for (const [key, ticket] of current) {
      if (!previous || previous.has(key)) continue;
      const data = { host: server.devices.host, workspace, ticket };
      void fetch("https://exp.host/--/api/v2/push/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: AbortSignal.timeout(8000),
        body: JSON.stringify({
          to: tokens,
          title: "Office Bot",
          body: "A ticket needs your attention",
          channelId: "tickets",
          data,
        }),
      })
        .then((response) => response.body?.cancel())
        .catch(() => {
          console.warn("Push notification unavailable");
        });
    }
    pending.set(workspace, current);
  });

  async function control(workspace: string, command: Control) {
    const entry = host.directory
      .read()
      .entries.find((entry) => entry.id === workspace);
    if (!entry) throw new RemoteError("denied");
    const current = server.devices.current?.invitation;
    const here = current?.role === "mobile" && current.workspace === workspace;
    switch (command.type) {
      case "wifi":
      case "invite":
        if (current && !here) throw new RemoteError("busy");
        await server.invite(entry.id, entry.name, "mobile");
        break;
      case "approve":
        if (!here) throw new RemoteError("denied");
        server.devices.approve(command.code);
        break;
      case "cancel":
        if (
          command.expires !== undefined &&
          command.expires !== server.devices.current?.expires
        )
          break;
        if (!here) throw new RemoteError("denied");
        server.devices.cancel();
        break;
      case "management":
        server.devices.manage(workspace, command.id, command.enabled);
        host.runtime(workspace).changed("team");
        break;
      case "revoke":
        if (!server.phones(workspace).some((phone) => phone.id === command.id))
          throw new RemoteError("denied");
        server.revoke(command.id);
        break;
      case "disable":
        throw new RemoteError("denied");
      case "status":
        break;
    }
    return server.state(workspace);
  }

  async function execute(
    device: Device,
    { workspace, name, args }: Operation,
  ): Promise<unknown> {
    const owner = device.role === "desktop";
    const { entries } = host.directory.read();
    const entry = entries.find((row) => row.id === workspace);
    if (name === "disconnect") {
      server.revoke(device.id);
      return accepted;
    }
    if (owner && name === "offices") return entries;
    if (!entry) throw new RemoteError("denied");
    if (owner && name === "create")
      return host.create(z.string().parse(args[0]));
    const runtime = host.runtime(workspace);
    const { store, service } = runtime;
    if (owner && name === "removeAgent")
      return removeAgent(runtime, id.parse(args[0]));
    const canManage = () =>
      device.management === true && server.devices.manages(device.id);
    const manager = owner || canManage();
    if (name === "officeRequest") {
      if (!canManage()) throw new RemoteError("management");
      if (!local) throw new RemoteError("hostOnly");
      const command = officeRequest.parse(args[0]);
      const verify = () => {
        if (!canManage()) throw new RemoteError("management");
        const current = host.directory.read().current;
        if (current.id !== workspace) throw new RemoteError("activeOffice");
        if (current.name !== args[1]) throw new RemoteError("conflict");
      };
      verify();
      if (!(await local.confirmOffice(entry.name, device.name, command)))
        throw new RemoteError("cancelled");
      verify();
      switch (command.type) {
        case "remove":
          if (host.remove(workspace) === "busy") throw new RemoteError("busy");
          for (const phone of server.phones(workspace)) server.revoke(phone.id);
          local.reload();
          return { removed: true };
        case "create":
        case "rename":
          host.change(workspace, { type: command.type, name: command.name });
          runtime.changed("team");
          break;
        case "switch": {
          const target = host.directory
            .read()
            .entries.find((item) => item.name === command.name);
          if (!target) throw new RemoteError("invalid");
          host.change(workspace, { type: "switch", id: target.id });
          break;
        }
        case "language":
          local.language(command.language);
          return accepted;
      }
      local.reload();
      return accepted;
    }
    if (name === "manage") {
      if (!manager) throw new RemoteError("management");
      return manage(runtime, args, projects, local, canManage);
    }
    runtime.pending++;
    try {
      const input = args[0];
      switch (name) {
        case "notify": {
          if (owner) throw new RemoteError("denied");
          server.devices.subscribe(
            device.id,
            pushToken.nullable().parse(input),
          );
          if (input && !pending.has(workspace))
            pending.set(workspace, waiting(workspace));
          return accepted;
        }
        case "searchChats": {
          const { query, before } = chatSearch.parse(input);
          return searchChats(store, query, before);
        }
        case "summary": {
          const conversations = store.conversations.history();
          const history = visibleChats(store);
          // Match only the requesting phone's local drafts. Empty threads
          // from other devices must not appear or change the history cursor.
          const drafts = new Set(z.array(id).optional().parse(args[1]));
          const cursor = id.nullish().parse(input);
          const offset = cursor
            ? history.findIndex((row) => row.thread === cursor) + 1
            : 0;
          if (cursor && !offset) throw new RemoteError("conflict");
          return summary.parse({
            more: history.length > offset + 60,
            ...(drafts.size && {
              draftThreads: conversations
                .filter(({ thread }) => drafts.has(thread))
                .map(({ thread, agentId }) => ({ id: thread, agentId })),
            }),
            deviceId: device.id,
            management: manager,
            notifications: server.devices.notifications(device.id),
            office: entry,
            waiting: service.requests.list().length,
            agents: store
              .office()
              .assignments.map(({ agent, avatarIndex }) => ({
                id: agent.id,
                name: agent.name,
                jobTitle: agent.jobTitle ?? "",
                avatar: avatarIndex,
                ...(manager && {
                  provider: agent.provider ?? "codex",
                  modelName: agent.model?.id,
                }),
              })),
            threads: history.slice(offset, offset + 60).map((row) => ({
              id: row.thread,
              agentId: row.agentId,
              title: row.title,
              preview: row.last.preview,
              at: row.last.at,
              status: row.last.status,
            })),
          });
        }
        case "conversation": {
          const { agentId, thread, fresh, before, through } =
            readChat.parse(input);
          if (
            (before && through) ||
            ((before || through) && (!thread || fresh))
          )
            throw new RemoteError("invalid");
          const address = { agentId, project: store.access.current(agentId) };
          if (thread) threadAddress(runtime, agentId, thread);
          const view = store.chat(
            address,
            fresh ? store.newChat(address) : thread,
          );
          if (view.projectUnavailable) throw new RemoteError("denied");
          const cursor = before ?? through;
          const index = cursor
            ? view.turns.findIndex((turn) => turn.id === cursor)
            : view.turns.length;
          if (index < 0) throw new RemoteError("conflict");
          const end = through ? index + 1 : index;
          const links = indexChatTickets(store.work.tickets.list());
          const turns = view.turns
            .slice(Math.max(0, end - 80), end)
            .map((turn) => {
              const created = links.created(turn.id).map((ticket) => ticket.id);
              const updated = updatedTicketIds(turn);
              const attached = turn.ticketContinuation
                ? []
                : (turn.ticketIds ?? []);
              const ids = [...new Set([...attached, ...created, ...updated])];
              return {
                ...turn,
                retry: turn === view.turns.at(-1) && !!retryMode(turn),
                review: !!turn.review,
                steps: manager ? turn.steps : undefined,
                ticketIds: attached,
                created,
                updated,
                ticketLinks: ids.length
                  ? links
                      .attached(ids)
                      .map(({ id, title, status }) => ({ id, title, status }))
                  : undefined,
              };
            });
          return conversation.parse({
            ...view,
            location: location(agentId, view.project),
            more: end > 80,
            turns,
          });
        }
        case "send":
          return await send(
            runtime,
            input,
            () => {
              if (
                !server.devices.devices().some((item) => item.id === device.id)
              )
                throw new RemoteError("denied");
            },
            canManage,
          );
        case "stopTurn": {
          const { agentId, thread, id } = stop.parse(input);
          service.stop(threadAddress(runtime, agentId, thread), id);
          return accepted;
        }
        case "tickets":
          return readTickets(store, args);
        case "ticketFile":
          return previewTicket(runtime, device.id, input);
        case "receipt": {
          const command = id.parse(input);
          const key =
            args[1] === "turn" ? "turn/" + command : device.id + "/" + command;
          return !!store.db
            .prepare("SELECT 1 FROM accepted_commands WHERE id=?")
            .get(key);
        }
        case "previewTicketFile":
          if (!manager) throw new RemoteError("management");
          return previewUpload(runtime, device.id, args);
        case "ticketAction":
          return applyTicket(runtime, device, input);
      }
      if (name === "management") {
        if (!manager) throw new RemoteError("management");
        return managementView(runtime, projects, !!local);
      }
      if (manager && name === "agentContext") {
        const agentId = id.parse(input);
        const address = args[1]
          ? threadAddress(runtime, agentId, id.parse(args[1]))
          : { agentId, project: store.access.current(agentId) };
        return { project: address.project, memories: store.memories(address) };
      }
      if (name === "reviewTurn" && !manager)
        throw new RemoteError("management");
      if (manager && name === "reviewTurn") {
        const address = threadAddress(
          runtime,
          id.parse(input),
          id.parse(args[1]),
        );
        return await desktop.get("review")!({ ...runtime, device: device.id }, [
          address,
          id.parse(args[2]),
        ]);
      }
      if (
        !owner &&
        (!manager ||
          ![
            "upload",
            "providerInfo",
            "sharedFiles",
            "previewSharedFile",
            "officeActivity",
          ].includes(name))
      )
        throw new RemoteError("denied");
      if (name === "snapshot")
        return {
          office: store.office(),
          locations: store.locations(),
          directory: {
            current: entry,
            entries,
            timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
          },
          drafts: readDrafts(store.db, device.id),
        };
      if (name === "discardUpload") {
        saveDraft(
          store.db,
          fileKey(z.string().parse(input) as FileDraftKey, device.id),
          null,
        );
        return accepted;
      }
      if (name === "upload" && !owner) {
        z.object({ key: z.literal("addSharedFiles") }).parse(input);
      }
      if (name === "upload")
        return await receiveFiles(runtime, device.id, input, () => {
          if (!server.devices.devices().some((row) => row.id === device.id))
            throw new RemoteError("denied");
        });

      if (name === "devices") {
        const cmd = z
          .discriminatedUnion("type", [
            z.strictObject({ type: z.literal("status") }),
            z.strictObject({ type: z.literal("cancel") }),
            z.strictObject({ type: z.literal("invite"), origin: z.string() }),
            z.strictObject({ type: z.literal("approve"), code: z.string() }),
            z.strictObject({ type: z.literal("revoke"), id }),
            z.strictObject({
              type: z.literal("management"),
              id,
              enabled: z.boolean(),
            }),
          ])
          .parse(input);
        return await control(workspace, cmd);
      }
      if (name === "providerInfo" && isProvider(input))
        return await accounts.readInfo(input);
      if (name === "projects")
        return projects.filter(
          (path) => !store.locations().projects.includes(path),
        );
      if (name === "addProject") {
        const [address, level, select, root] = z
          .tuple([
            z.object({
              agentId: id,
              project: z.string(),
              thread: id.optional(),
            }),
            z.enum(levels),
            z.boolean(),
            z.string(),
          ])
          .parse(args);
        if (!projects.includes(root) || realpathSync(root) !== root)
          throw new RemoteError("denied");
        const locations = store.addProject(
          {
            agentId: address.agentId,
            project: address.project,
            ...(address.thread && { thread: address.thread }),
          },
          root,
          level,
          select,
        );
        if (select) runtime.changed(chatTopic(address.agentId), "history");
        return locations;
      }
      // Only explicitly registered portable operations are available to paired desktops.
      const handler = desktop.get(name);
      if (!handler) throw new RemoteError("denied");
      return await handler({ ...runtime, device: device.id }, args);
    } finally {
      runtime.pending--;
    }
  }

  return {
    server,
    control,
    close() {
      controller.abort();
      unsubscribe();
      server.close();
    },
  };
}
