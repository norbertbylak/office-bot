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
import { hash } from "node:crypto";
import { OfficeServer, type LocalRoute } from "@office-bot/host";
import {
  z,
  board,
  pushToken,
  conversation,
  id,
  message,
  readChat,
  RemoteError,
  stop,
  summary,
  ticketCommand,
  type Control,
  type Device,
  type Operation,
} from "@office-bot/shared";
import {
  pendingQuestion,
  rejected,
  ticketLocked,
  isAutomaticStatus,
  type Ticket,
  type TicketStatus,
} from "#shared/work/tickets";
import {
  canMessageAgent,
  canResume,
  outputVersion,
} from "#shared/work/decision";
import { discussionEntries } from "#shared/work/discussionEntries";
import { isProvider } from "#shared/chat/providers";
import type { WorkCommand } from "#shared/work/board";
import { providerAccounts } from "../providers/accounts";
import { receiveFiles, previewUpload } from "./remote-files";
import { importFiles } from "./chat-files";
import {
  commandContext,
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
    service.sendMessage(
      { ...address, id, text, fileIds },
      undefined,
      undefined,
      { digest },
    );
  };
  if (!file) {
    deliver([]);
    return accepted;
  }
  await importFiles(
    dataDir,
    [{ name: file.name, read: () => Buffer.from(file.data, "base64") }],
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

function mobileDetails(
  ticket: Ticket,
  byId: ReadonlyMap<number, Ticket>,
  statuses: TicketStatus[],
) {
  // Keep the existing chronological wire order. Questions and legacy results
  // are display entries and must never increase the comment position.
  return {
    activity: discussionEntries(ticket)
      .reverse()
      .map((item) => (item.at === undefined ? { ...item, at: 0 } : item)),
    files: ticket.files,
    report: ticket.report,
    creatorId: ticket.creatorId,
    canMessage: canMessageAgent(ticket),
    canResume: canResume(ticket),
    approval: !!ticket.approval,
    outputVersion: outputVersion(ticket),
    reason: rejected(ticket)
      ? "rejected"
      : (ticket.recovery?.reason ?? ticket.blockReason ?? undefined),
    note: ticket.status === "blocked" ? ticket.note : undefined,
    dependencies: ticket.dependsOn?.map((id) => {
      const dependency = byId.get(id);
      return {
        id,
        title: dependency?.title ?? "",
        status: dependency?.status ?? "unknown",
        label: statuses.find((s) => s.id === dependency?.status)?.label,
      };
    }),
  };
}

function apply(runtime: WorkspaceRuntime, device: Device, input: unknown) {
  const { action, id } = ticketCommand.parse(input);
  let command: WorkCommand;
  if (action.type === "ticket") {
    const current = action.current;
    const previous = current
      ? runtime.store.work.tickets.find(current.id)
      : undefined;
    command = {
      type: "ticket",
      ...(current && { current }),
      draft: {
        ...action.draft,
        ...(previous && {
          goalId: previous.goalId,
          dependsOn: previous.dependsOn ?? [],
        }),
      },
    };
  } else command = action;
  try {
    runtime.dispatcher.change(command, commandContext(device.id, id, action));
  } catch {
    throw new RemoteError("conflict");
  }
  return accepted;
}

export function serveOffice(
  host: WorkspaceHost,
  origin: string | LocalRoute,
  projects: readonly string[] = [],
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
        case "summary": {
          const history = store.conversations
            .history()
            .filter((row) => row.last);
          const cursor = id.optional().parse(input);
          const offset = cursor
            ? history.findIndex((row) => row.thread === cursor) + 1
            : 0;
          if (cursor && !offset) throw new RemoteError("conflict");
          return summary.parse({
            more: history.length > offset + 60,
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
              })),
            threads: history.slice(offset, offset + 60).map((row) => ({
              id: row.thread,
              agentId: row.agentId,
              title: row.title,
              preview: row.last?.preview ?? "",
            })),
          });
        }
        case "conversation": {
          const { agentId, thread, fresh, before } = readChat.parse(input);
          if (before && (!thread || fresh)) throw new RemoteError("invalid");
          const address = { agentId, project: store.access.current(agentId) };
          if (thread) threadAddress(runtime, agentId, thread);
          const view = store.chat(
            address,
            fresh ? store.newChat(address) : thread,
          );
          if (view.projectUnavailable) throw new RemoteError("denied");
          const end = before
            ? view.turns.findIndex((turn) => turn.id === before)
            : view.turns.length;
          if (end < 0) throw new RemoteError("conflict");
          return conversation.parse({
            ...view,
            location: location(agentId, view.project),
            more: end > 80,
            turns: view.turns.slice(Math.max(0, end - 80), end),
          });
        }
        case "send":
          return await send(runtime, input, () => {
            if (!server.devices.devices().some((item) => item.id === device.id))
              throw new RemoteError("denied");
          });
        case "stopTurn": {
          const { agentId, thread, id } = stop.parse(input);
          service.stop(threadAddress(runtime, agentId, thread), id);
          return accepted;
        }
        case "tickets": {
          const offset = z.int().nonnegative().parse(input);
          const selected =
            args[1] === undefined
              ? undefined
              : z.int().positive().parse(args[1]);
          const { tickets, statuses } = store.work.board();
          const byId = new Map(tickets.map((ticket) => [ticket.id, ticket]));
          const priority = (t: (typeof tickets)[number]) =>
            Number(Boolean(pendingQuestion(t)));
          return board.parse({
            statuses: statuses.filter((s) => !isAutomaticStatus(s.id)),
            tickets: tickets
              .filter(
                (ticket) => selected === undefined || ticket.id === selected,
              )
              .sort((a, b) => priority(b) - priority(a) || b.id - a.id)
              .slice(offset, offset + 40)
              .map((ticket) => {
                const question = pendingQuestion(ticket);
                return {
                  id: ticket.id,
                  version: ticket.version,
                  title: ticket.title,
                  description: ticket.description,
                  status: ticket.status,
                  agentId: ticket.agentId,
                  editable:
                    !ticketLocked(ticket) && !isAutomaticStatus(ticket.status),
                  position: ticket.activity?.length ?? 0,
                  activity: [],
                  ...(selected && mobileDetails(ticket, byId, statuses)),
                  question:
                    question?.requestType === "decision"
                      ? { ...question, suggestions: ["approve", "reject"] }
                      : question,
                };
              }),
          });
        }
        case "ticketAction":
          return apply(runtime, device, input);
      }
      if (!owner) throw new RemoteError("denied");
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
      if (name === "upload")
        return await receiveFiles(runtime, device.id, input, () => {
          if (!server.devices.devices().some((row) => row.id === device.id))
            throw new RemoteError("denied");
        });
      if (name === "previewTicketFile")
        return previewUpload(runtime, device.id, args);
      if (name === "devices") {
        const cmd = z
          .discriminatedUnion("type", [
            z.strictObject({ type: z.literal("status") }),
            z.strictObject({ type: z.literal("cancel") }),
            z.strictObject({ type: z.literal("invite"), origin: z.string() }),
            z.strictObject({ type: z.literal("approve"), code: z.string() }),
            z.strictObject({ type: z.literal("revoke"), id }),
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
