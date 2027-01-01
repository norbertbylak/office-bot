import { ticketGroups } from "#shared/work/ticketGroups";
import { discussionEntries } from "#shared/work/discussionEntries";
import { visibleChats } from "./remote-chats";
import { canMessageAgent } from "#shared/work/decision";
import { AgentRequired } from "../work/tickets/ticket-service";
import { LinkedTicket } from "../work/tickets/ticket-changes";
import { ProjectAccessDenied } from "./project-access";
import type { Device } from "@office-bot/shared";
import { extname } from "node:path";
import {
  board,
  fileRequest,
  maxUploadBytes,
  RemoteError,
  ticketCommand,
  ticketPageSize,
  ticketQuery,
  type Ticket as MobileTicket,
} from "@office-bot/shared";
import { officeOwnerId } from "#shared/office/team";
import type { WorkCommand } from "#shared/work/board";
import { canResume, outputVersion } from "#shared/work/decision";
import {
  remainingDependencies,
  retainedProject,
} from "#shared/work/dependencies";
import {
  isAutomaticStatus,
  pendingQuestion,
  rejected,
  ticketLocked,
  type Ticket,
  type TicketFile,
} from "#shared/work/tickets";
import { privateSpace, projectAccess } from "#shared/workspace/locations";
import { TicketConflict } from "../work/tickets/ticket-changes";
import type { WorkspaceRuntime } from "./host";
import { imageMediaType } from "./image-media-type";
import { commandContext } from "./operations";
import { previewUpload } from "./remote-files";

type Store = WorkspaceRuntime["store"];

function controls(
  store: Store,
  members: ReadonlySet<string>,
  ticket: Ticket,
): Pick<MobileTicket, "operation" | "reason"> {
  if (rejected(ticket)) return { reason: "rejected" };
  if (ticket.approval) return { reason: "approval" };
  if (ticket.status === "running")
    return ticket.chat
      ? { operation: "pauseTicket", reason: "activeWork" }
      : { reason: "noChat" };
  if (ticket.status === "waiting") return { reason: "dependencies" };
  if (ticket.status === "consulting") return { reason: "activeWork" };
  if (ticket.status === "question") return {};
  if (ticketLocked(ticket)) return { reason: "reporting" };
  if (!["backlog", "todo", "blocked"].includes(ticket.status)) return {};
  const { agentId, project } = ticket;
  if (!agentId) return { reason: "assignAgent" };
  if (agentId === officeOwnerId) return { reason: "ownerTask" };
  if (
    !project ||
    !members.has(agentId) ||
    !store.access.canUse({ agentId, project })
  )
    return { reason: "noProject" };
  if (ticket.status === "todo") return { reason: "queued" };
  return { operation: ticket.status === "backlog" ? "queue" : "resumeTicket" };
}

function fileDetails(store: Store, ticket: Ticket) {
  const sizes = new Map(
    store.db
      .prepare(
        "SELECT id, length(content) AS bytes FROM ticket_files WHERE ticket=?",
      )
      .all(ticket.id)
      .map((row) => [Number(row.id), Number(row.bytes)]),
  );
  function describe(file: TicketFile, question?: number) {
    return {
      ...file,
      question,
      bytes: sizes.get(file.id) ?? null,
      type:
        imageMediaType(file.name) ??
        (extname(file.name).slice(1).toUpperCase() || "—"),
    };
  }
  let version = 0;
  return {
    files: ticket.files?.map((file) => describe(file)) ?? [],
    answers:
      ticket.questions?.flatMap(({ id, agentId, text, reply, isOutput }) =>
        reply
          ? [
              {
                id,
                agentId,
                text,
                outputVersion: isOutput ? ++version : undefined,
                choice: reply.choice,
                comment: reply.comment,
                files: reply.files?.map((file) => describe(file, id)) ?? [],
              },
            ]
          : [],
      ) ?? [],
  };
}

export function previewTicket(
  runtime: WorkspaceRuntime,
  device: string,
  input: unknown,
) {
  const request = fileRequest.parse(input);
  const ticket = runtime.store.work.tickets.find(request.ticket);
  const files =
    request.question === undefined
      ? ticket?.files
      : ticket?.questions?.find((item) => item.id === request.question)?.reply
          ?.files;
  if (!files?.some((file) => file.id === request.file))
    throw new RemoteError("denied");
  return previewUpload(runtime, device, [request.ticket, request.file]);
}

export function readTickets(store: Store, args: unknown[]) {
  // Older clients pass the page offset and ticket number separately.
  const { offset, selected, query, decisions, ...filters } = ticketQuery.parse(
    typeof args[0] === "number"
      ? { offset: args[0], selected: args[1] }
      : args[0],
  );
  const { tickets, statuses, goals } = store.work.board();
  const list =
    selected === undefined
      ? ticketGroups(
          { tickets, statuses },
          { ...filters, search: query, decisions },
        )
      : undefined;
  const matches = list
    ? list.groups.flatMap(({ items }) => items)
    : tickets.filter(({ id }) => id === selected);
  const start = selected ? 0 : offset;
  const end = start + ticketPageSize;
  const locations = store.locations();
  const agents = store.office().assignments;
  const members = new Set(agents.map(({ agent }) => agent.id));
  return board.parse({
    goals,
    counts: list && {
      open: list.open,
      completed: list.completed,
      groups: Object.fromEntries(
        list.groups.map(({ id, items }) => [id, items.length]),
      ),
    },
    more: matches.length > end,
    statuses: statuses.filter((item) => !isAutomaticStatus(item.id)),
    tickets: matches.slice(start, end).map((ticket) => {
      const question = pendingQuestion(ticket);
      const detail = selected !== undefined;
      const activity = detail ? (ticket.activity ?? []) : [];
      const materials = detail
        ? fileDetails(store, ticket)
        : { files: [], answers: [] };
      const answers = new Map(
        materials.answers.map((item) => [item.id, item.files]),
      );
      const unavailableAgents = detail
        ? agents.flatMap(({ agent }) => {
            const project =
              retainedProject(ticket, agent.id) ??
              locations.selected[agent.id] ??
              privateSpace(agent.id);
            return projectAccess(locations, { agentId: agent.id, project }) ===
              "none"
              ? [agent.id]
              : [];
          })
        : [];
      return {
        ...ticket,
        chats: detail ? visibleChats(store, ticket.id) : [],
        ...controls(store, members, ticket),
        canDelete: !ticketLocked(ticket),
        canAddress: canMessageAgent(ticket),
        reportFailed: ticket.report?.state === "failed",
        revisionFailed:
          !!ticket.approval && ticket.status === "blocked" && !!ticket.agentId,
        worktree: !!ticket.worktreeProject,
        editable: !ticketLocked(ticket),
        canComment: !ticket.approval,
        unavailableAgents,
        waitingOn: detail
          ? remainingDependencies(ticket.dependsOn, (id) =>
              store.work.tickets.find(id),
            )
          : [],
        position: ticket.activity?.length ?? 0,
        activity: detail
          ? discussionEntries(ticket)
              .reverse()
              .map((item) =>
                "reply" in item
                  ? {
                      ...item,
                      reply: { ...item.reply, files: answers.get(item.id) },
                    }
                  : { ...item, at: item.at ?? 0 },
              )
          : [],
        canMessage: canMessageAgent(ticket),
        canResume: canResume(ticket),
        approval: !!ticket.approval,
        outputVersion: outputVersion(ticket),
        blockReason: rejected(ticket)
          ? "rejected"
          : (ticket.recovery?.reason ?? ticket.blockReason ?? undefined),
        note: ticket.status === "blocked" ? ticket.note : undefined,
        dependencies: detail
          ? ticket.dependsOn?.map((id) => {
              const dependency = store.work.tickets.find(id);
              return {
                id,
                title: dependency?.title ?? "",
                status: dependency?.status ?? "unknown",
                label: statuses.find((s) => s.id === dependency?.status)?.label,
              };
            })
          : undefined,
        result: activity.findLast(
          (item) => item.kind === "result" || item.kind === "reply",
        ),
        ...materials,
        question: question && {
          ...question,
          suggestions:
            question.requestType === "decision"
              ? ["approve", "reject"]
              : question.suggestions,
          workflow: ticket.approval?.runId != null,
          acceptsFiles:
            question.requestType === "materials" &&
            ticket.chat?.agentId === question.agentId,
          outputVersion: question.isOutput ? outputVersion(ticket) : undefined,
        },
      };
    }),
  });
}

export function applyTicket(
  runtime: WorkspaceRuntime,
  device: Device,
  input: unknown,
) {
  const { action, id } = ticketCommand.parse(input);
  const manager = device.role === "desktop" || device.management;
  if (
    !manager &&
    (![
      "ticket",
      "comment",
      "answerTicket",
      "pauseTicket",
      "resumeTicket",
      "queue",
    ].includes(action.type) ||
      (action.type === "ticket" &&
        (action.draft.project !== undefined || action.removedFiles?.length)) ||
      (action.type === "queue" && action.tickets.length > 1))
  )
    throw new RemoteError("management");
  let command: WorkCommand;
  if (action.type === "ticket") {
    const current = action.current;
    const previous = current
      ? runtime.store.work.tickets.find(current.id)
      : undefined;
    command = {
      type: "ticket",

      ...(action.removedFiles && { removedFiles: action.removedFiles }),
      ...(action.newGoal !== undefined && { newGoal: action.newGoal }),
      ...(current && { current }),
      draft: {
        ...(previous && {
          goalId: previous.goalId,
          dependsOn: previous.dependsOn ?? [],
          ...(previous.description === action.draft.description && {
            mentions: previous.mentions,
          }),
        }),
        title: action.draft.title,
        description: action.draft.description,
        agentId: action.draft.agentId,
        status: action.draft.status,
        ...(action.draft.goalId !== undefined && {
          goalId: action.draft.goalId,
        }),
        ...(action.draft.project !== undefined && {
          project: action.draft.project,
        }),
        ...(action.draft.mentions && { mentions: action.draft.mentions }),
        ...(action.draft.dependsOn && { dependsOn: action.draft.dependsOn }),
      },
    };
  } else if (action.type === "answerTicket") {
    command = {
      type: action.type,
      current: action.current,
      reply: action.reply,
    };
  } else command = action as WorkCommand;
  try {
    const files =
      "files" in action
        ? action.files?.map((file) => ({
            name: file.name,
            content: Buffer.from(file.data, "base64"),
          }))
        : undefined;
    if (
      files &&
      files.reduce((total, file) => total + file.content.length, 0) >
        maxUploadBytes
    )
      throw new RemoteError("limit");
    runtime.dispatcher.change(command, {
      ...commandContext(device.id, id, action),
      ...(files?.length && { files }),
      ...(action.type === "answerTicket" &&
        action.question !== undefined && { question: action.question }),
    });
  } catch (error) {
    if (error instanceof RemoteError) throw error;
    if (
      action.type === "queue" &&
      action.tickets.some(
        (item) =>
          runtime.store.work.tickets.find(item.id)?.version !== item.version,
      )
    )
      throw new RemoteError("conflict");
    if (error instanceof AgentRequired) throw new RemoteError("agentRequired");
    if (error instanceof LinkedTicket) throw new RemoteError("linked");
    if (error instanceof ProjectAccessDenied) throw new RemoteError("project");
    if (
      error instanceof TicketConflict ||
      (error instanceof Error && /stale|changed/i.test(error.message))
    )
      throw new RemoteError("conflict");
    if ("current" in action && action.current && action.type !== "workflow") {
      const ticket = runtime.store.work.tickets.find(action.current.id);
      if (
        !ticket ||
        ticket.version !== action.current.version ||
        ("position" in action &&
          action.position !== (ticket.activity?.length ?? 0))
      )
        throw new RemoteError("conflict");
      if (
        action.type === "answerTicket" ||
        action.type === "resumeTicket" ||
        action.type === "pauseTicket"
      )
        throw new RemoteError("unavailable");
      if (ticketLocked(ticket)) throw new RemoteError("locked");
    }
    throw new RemoteError("invalid");
  }
  return { accepted: true };
}
