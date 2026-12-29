import { ticketLocked } from "#shared/work/tickets";
import { terminal } from "../tools/registry";
import type { Operation } from "../tools/session";
import type { SendRequest, WorkStep } from "#shared/chat/conversation";
import { officeManager, type Agent } from "#shared/office/team";
import { defaultProvider, type Provider } from "#shared/chat/providers";
import {
  privateSpace,
  projectAccess,
  projectForPeer,
} from "#shared/workspace/locations";
import type { WorkspaceStore } from "../db/workspace-store";
import type { AgentAnswer, ChatProvider } from "../providers/contract";
import { ProviderFailure } from "../providers/contract";
import {
  patchTicket,
  selectTickets,
  TicketConflict,
  type TicketChanges,
  type TicketSelection,
} from "../work/tickets/ticket-changes";
import { answerFormats } from "../providers/answer";
import {
  consultationWorkspace,
  type RunWorkspace,
} from "../workspace/agent-workspace";
import { renderPrompt } from "./prompts/render";
import type { TurnClock } from "./turn-clock";
import { roster, skillContext } from "./context";
import type { AccessRequests } from "./access-requests";

interface ContactContext {
  checkout?: RunWorkspace["worktree"];
  requests: AccessRequests;
  request: SendRequest;
  store: WorkspaceStore;
  dataDir: string;
  clock: TurnClock;
  resolveProvider: (provider: Provider) => Pick<ChatProvider, "sendMessage">;
  onReply: (reply: string) => void;
  activity: (step: WorkStep) => void;
}

interface ToolContext extends ContactContext {
  selection: TicketSelection;
}

export interface ResolvedTurn {
  answer: AgentAnswer;
  actorId: string;
  changes?: TicketChanges;
}

function peerContext(
  store: WorkspaceStore,
  target: Agent,
  project: string,
  question: string,
) {
  const agentId = target.id;
  const projectFiles = store.locations().projects.includes(project);
  return {
    user: question,
    projectFiles,
    memories: store.memory.recall({ agentId, project }, question),
    activity: store.conversations.recentWork({ agentId, project }),
  };
}

async function resolveTicketTool(
  answer: AgentAnswer,
  tool: Extract<
    AgentAnswer["tool"],
    { name: "update_tickets" | "delete_tickets" }
  >,
  { request, store, selection, requests, clock }: ToolContext,
): Promise<ResolvedTurn> {
  const sender = request.agentId;
  if (projectAccess(store.locations(), request) !== "write")
    throw new TicketConflict();
  if (tool.name === "update_tickets") {
    const edits = tool.changes;
    const result = { answer: { ...answer, tool: null }, actorId: sender };
    if (!Array.isArray(edits))
      return { ...result, changes: { kind: "goal", name: edits.goal } };
    const items = selectTickets(
      selection,
      edits.map((edit) => edit.key),
    );
    return {
      ...result,
      changes: {
        kind: "update",
        items: items.map((current, i) => patchTicket(current, edits[i]!)),
      },
    };
  }
  const keys = tool.keys;
  const items = selectTickets(selection, keys);
  if (items.some(ticketLocked)) throw new TicketConflict();
  const decision = await clock.waitForUser(
    requests.ask(
      request,
      {
        operation: "deleteTickets",
        targetId: sender,
        turnId: request.id,
        temporary: true,
        question: items
          .map(
            ({ id, title }) =>
              "TASK-" + id + " · " + title.replace(/\s+/g, " "),
          )
          .join("\n"),
      },
      clock.signal,
    ),
  );
  if (decision !== "once") throw new ProviderFailure("deleteCancelled");
  return {
    actorId: sender,
    answer: { reply: JSON.stringify({ deletedTickets: keys }) },
    changes: { kind: "delete", items },
  };
}

async function askForAccess(
  { request, requests, clock }: ContactContext,
  targetId: string,
  question: string,
  level: "read" | "write",
  temporary: boolean,
) {
  const decision = await clock.waitForUser(
    requests.ask(
      request,
      { question, level, temporary, targetId, turnId: request.id },
      clock.signal,
    ),
  );
  clock.signal.throwIfAborted();
  clock.progress("working");
  return decision;
}

// Each recipient has their own restricted session and cannot call another peer.
async function contact(
  tool: Operation<"ask_agent" | "delegate_to_manager">,
  tools: ContactContext,
) {
  const { request, store, dataDir, clock, resolveProvider, activity, onReply } =
    tools;
  const { signal, progress } = clock;
  const team = store.office().assignments;
  const delegated = tool.name === "delegate_to_manager";
  const target = delegated
    ? officeManager(team)
    : team.find(({ agent }) => agent.id === tool.agentId)?.agent;
  if (!target || target.id === request.agentId)
    throw new Error("Invalid recipient");
  const project =
    !delegated && tool.scope !== "project"
      ? privateSpace(target.id)
      : projectForPeer(request, target.id);
  const peer = { project, agentId: target.id };
  const question = delegated
    ? request.text
    : tool.question.trim().slice(0, 4000);
  if (!question.trim()) throw new Error("Empty request");
  const once =
    !store.access.canUse(peer) &&
    (await askForAccess(tools, target.id, question, "read", true)) === "once";
  const mode = delegated ? "delegated" : "peer";
  const context = delegated
    ? {
        user: request.text,
        context: tool.context.slice(0, 4000),
        work: { roster: roster(team) },
      }
    : tool.scope === "shared"
      ? { user: question, projectFiles: false }
      : peerContext(store, target, project, question);
  const { id, name, jobTitle, instructions } = target;
  signal.throwIfAborted();
  activity({ kind: "contact", detail: name, partnerId: id });
  const attribution = delegated
    ? "**" + name.replace(/[\\`*_{}[\]()<>#|]/g, "\\$&") + "**\n\n"
    : "";
  const send = (workspace: RunWorkspace) =>
    resolveProvider(target.provider ?? defaultProvider).sendMessage({
      workspace:
        tools.checkout &&
        peer.project === request.project &&
        !delegated &&
        tool.scope === "project"
          ? {
              ...workspace,
              directory: tools.checkout.directory,
              worktree: tools.checkout,
            }
          : workspace,
      model: target.model,
      response: answerFormats[mode],
      prompt: renderPrompt(mode, {
        name,
        jobTitle,
        instructions,
        skills: skillContext(target, {
          project: "projectFiles" in context && context.projectFiles,
        }),
        sharedDirectory: workspace.sharedDirectory,
        ...context,
      }),
      signal,
      progress,
      onReply: (reply) => {
        if (delegated && !signal.aborted)
          onReply(reply ? attribution + reply : "");
      },
      bind: () => {},
      activity: () => {},
    });
  const result = delegated
    ? await send(consultationWorkspace(dataDir))
    : await store.access.consult(dataDir, peer, once, send);
  signal.throwIfAborted();
  if (!store.office().assignments.some(({ agent }) => agent.id === id))
    throw new Error("Recipient no longer available");

  return { id, name, result, reply: attribution + result.reply };
}

export async function consultAgent(
  tool: Operation<"ask_agent">,
  tools: ContactContext,
) {
  const { id, name, reply } = await contact(tool, tools);
  // Only public text enters the sender's loop. Never run a peer's actions.
  tools.activity({ kind: "summary", detail: reply });
  return { agentId: id, name, reply };
}

export async function resolveOfficeTool(
  answer: AgentAnswer,
  tools: ToolContext,
): Promise<ResolvedTurn> {
  const { request, store, activity } = tools;
  const { tool } = answer;
  const sender = request.agentId;
  if (!tool) return { answer, actorId: sender };
  if (!terminal(tool)) throw new Error("Unresolved tool");
  if (answer.workflow || answer.tickets?.length || answer.approvalTitle)
    throw new Error("Conflicting operations");

  if (tool.name === "update_tickets" || tool.name === "delete_tickets")
    return resolveTicketTool(answer, tool, tools);
  if (tool.name === "create_agents") return { answer, actorId: sender };

  const team = store.office().assignments;
  const manager = officeManager(team);
  if (tool.name === "request_access") {
    const target = team.find(({ agent }) => agent.id === tool.agentId)?.agent;
    if (!target || target.id === sender) throw new Error("Invalid recipient");
    const project = projectForPeer(request, target.id);
    const peer = { project, agentId: target.id };
    const locations = store.locations();
    if (
      sender !== manager.id ||
      !locations.projects.includes(project) ||
      projectAccess(locations, request) !== "write"
    )
      throw new Error("Cannot request access");
    const current = projectAccess(locations, peer);
    if (current !== "write" && current !== tool.level)
      await askForAccess(
        tools,
        target.id,
        tool.reason.slice(0, 500),
        tool.level,
        false,
      );
    // The model's provisional reply may still be asking for confirmation.
    const granted = projectAccess(store.locations(), peer);
    if (granted === "none") throw new Error("Missing grant");
    activity({ kind: "accessGranted", detail: target.name, granted });
    return {
      answer: {
        reply: JSON.stringify({ agentId: target.id, access: granted }),
      },
      actorId: sender,
    };
  }
  const { id, result, reply } = await contact(tool, tools);
  if (
    result.workflow ||
    result.tickets?.length ||
    result.approvalTitle ||
    (result.tool && result.tool.name !== "create_agents")
  )
    throw new Error("Invalid delegated operation");
  return { answer: { tool: result.tool ?? null, reply }, actorId: id };
}
