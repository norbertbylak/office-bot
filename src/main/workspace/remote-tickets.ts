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
import { outputVersion } from "#shared/work/decision";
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
import type { CommandContext } from "../work/work-service";
import type { WorkspaceRuntime } from "./host";
import { imageMediaType } from "./image-media-type";
import { commandContext } from "./operations";
import { previewUpload } from "./remote-files";

type Store = WorkspaceRuntime["store"];

function controls(
  store: Store,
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
    !store.office().assignments.some(({ agent }) => agent.id === agentId) ||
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
  const { offset, selected, query, decisions } = ticketQuery.parse(
    typeof args[0] === "number"
      ? { offset: args[0], selected: args[1] }
      : args[0],
  );
  const { tickets, statuses } = store.work.board();
  const needle = query.trim().toLowerCase();
  const priority = (t: Ticket) => Number(Boolean(pendingQuestion(t)));
  const matches = tickets
    .filter((ticket) => {
      if (selected !== undefined) return ticket.id === selected;
      if (decisions && !pendingQuestion(ticket)) return false;
      return (
        !needle ||
        [`TASK-${ticket.id}`, ticket.title, ticket.description].some((value) =>
          value.toLowerCase().includes(needle),
        )
      );
    })
    .sort((a, b) => priority(b) - priority(a) || b.id - a.id);
  const start = selected ? 0 : offset;
  const end = start + ticketPageSize;
  const locations = store.locations();
  const agents = store.office().assignments;
  return board.parse({
    more: matches.length > end,
    statuses: statuses.filter((item) => !isAutomaticStatus(item.id)),
    tickets: matches.slice(start, end).map((ticket) => {
      const question = pendingQuestion(ticket);
      const detail = selected !== undefined;
      const activity = detail ? (ticket.activity ?? []) : [];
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
        ...(detail && controls(store, ticket)),
        editable: !ticketLocked(ticket),
        canComment: !ticket.approval,
        unavailableAgents,
        waitingOn: detail
          ? remainingDependencies(ticket.dependsOn, (id) =>
              store.work.tickets.find(id),
            )
          : [],
        position: ticket.activity?.length ?? 0,
        activity: activity.slice(-25),
        result: activity.findLast(
          (item) => item.kind === "result" || item.kind === "reply",
        ),
        ...(detail ? fileDetails(store, ticket) : { files: [], answers: [] }),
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
  device: string,
  input: unknown,
) {
  const { action, id } = ticketCommand.parse(input);
  const { store } = runtime;
  const context: CommandContext = commandContext(device, id, action);
  const current = action.type === "queue" ? action.tickets[0] : action.current;
  const previous = current && store.work.tickets.find(current.id);
  // The domain checks the receipt before the revision. A retry of an accepted
  // command may refer to a ticket that has since changed or disappeared.
  const stale =
    (current && previous?.version !== current.version) ||
    (action.type === "comment" &&
      action.position !== (previous?.activity?.length ?? 0));
  if ("files" in action && action.files) {
    context.files = action.files.map(({ name, data }) => ({
      name,
      content: Buffer.from(data, "base64"),
    }));
    if (
      context.files.reduce((sum, file) => sum + file.content.length, 0) >
      maxUploadBytes
    )
      throw new RemoteError("limit");
  }
  let command: WorkCommand;
  if (action.type === "ticket") {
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
  } else if (action.type === "answerTicket") {
    if (action.question !== undefined) context.question = action.question;
    command = {
      type: action.type,
      current: action.current,
      reply: action.reply,
    };
  } else {
    if (
      !stale &&
      action.type !== "comment" &&
      (!previous || controls(store, previous).operation !== action.type)
    )
      throw new RemoteError("unavailable");
    command = action;
  }
  try {
    runtime.dispatcher.change(command, context);
  } catch (error) {
    throw new RemoteError(
      stale || error instanceof TicketConflict ? "conflict" : "unavailable",
    );
  }
  return { accepted: true };
}
