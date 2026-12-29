import { skills, toolsForSkills, type SkillTool } from "#shared/office/skills";
import { recommendations, specialists } from "#shared/office/specialists";
import { canUseFlow } from "../tools/projects";
import { basename } from "node:path";
import { defaultProvider, type Provider } from "#shared/chat/providers";
import type { SendRequest, Turn } from "#shared/chat/conversation";
import {
  officeManager,
  type Agent,
  type Assignment,
} from "#shared/office/team";
import {
  computerSpace,
  projectAccess,
  type ChatAddress,
  type Locations,
} from "#shared/workspace/locations";
import { ownerGuidance } from "#shared/work/guidance";
import { sameProject, displayTickets } from "#shared/work/dependencies";
import {
  ticketLimits,
  visibleInProject,
  ticketLocked,
  type Ticket,
} from "#shared/work/tickets";
import type { WorkspaceStore } from "../db/workspace-store";
import { previousOutput, type Job, type TicketJob } from "../work/job";
import {
  usesProviderTools,
  type RunWorkspace,
} from "../workspace/agent-workspace";
import { imageMediaType } from "../workspace/image-media-type";
import { storedFilePath } from "../workspace/chat-files";
import { renderPrompt, type PromptMode } from "./prompts/render";

function ticketSummary({ id, title, status, agentId, dependsOn }: Ticket) {
  return {
    key: "TASK-" + id,
    title,
    status,
    agentId,
    dependsOn: dependsOn?.length ? dependsOn : undefined,
  };
}

function ticketUpdates(ticket: Ticket) {
  return {
    ...ticketSummary(ticket),
    lastUpdate: ticket.note,
    reportState: ticket.report?.state,
    reportFailure:
      ticket.report?.state === "failed" ? ticket.report.reason : undefined,
    report:
      ticket.report?.state === "sent"
        ? ticket.report.text.slice(0, 2000)
        : undefined,
  };
}

function referencedTickets(
  store: WorkspaceStore,
  request: SendRequest,
  visible: (ticket: Ticket) => boolean,
) {
  const attached = store.work.attached(request.ticketIds ?? []);
  const references = new Set<number>();
  for (const [key] of request.text.matchAll(/TASK-\d+/gi)) {
    const id = Number(key.slice(5));
    if (Number.isSafeInteger(id) && !request.ticketIds?.includes(id))
      references.add(id);
  }
  const mentioned = store.work.tickets.mentioned([...references]);
  return [...attached, ...mentioned].filter(visible);
}

function ticketDetails(ticket: Ticket) {
  return {
    ...ticketUpdates(ticket),
    description: ticket.description,
    files: ticket.files,
    creatorId: ticket.creatorId ?? null,
    activity: ticket.activity,
    questions: ticket.questions ?? [],
    locked: ticketLocked(ticket),
  };
}

interface SkillInputs {
  providerTools?: boolean;
  project: boolean;
  files?: boolean;
  images?: boolean;
  desktop?: boolean;
}

const toolGuidance: Record<SkillTool, string> = {
  files:
    "Read the supplied attachments by their listed paths. Cite file names and locations.",
  images:
    "Inspect the attached images directly. Match screen states before comparing.",
  project:
    "Inspect the selected project with the provider's file or shell tools within the current permissions.",
  desktop:
    "For authorized live checks, use the office_desktop MCP tools offered by the provider. Verify the active window and capture only relevant evidence.",
};

export function skillContext(agent: Agent, available: SkillInputs) {
  const id = agent.specialist;
  if (!id || !Object.hasOwn(specialists, id)) return;
  const { skills: ids, recommendedTools } = specialists[id];
  return {
    recommendedTools: available.providerTools
      ? recommendedTools.map((tool) => recommendations[tool].name)
      : undefined,
    methods: ids.map((name) => ({
      name,
      instructions: skills[name].instructions,
    })),
    toolGuidance: toolsForSkills(ids)
      .filter((tool) => available[tool])
      .map((tool) => toolGuidance[tool]),
  };
}

export function roster(
  team: readonly Assignment[],
  locations?: Locations,
  project?: string,
) {
  const coordinator = officeManager(team).id;
  return team.map(({ agent }) => ({
    id: agent.id,
    name: agent.name,
    jobTitle: agent.jobTitle,
    access:
      project && locations?.policies[project]
        ? projectAccess(locations, { agentId: agent.id, project })
        : undefined,
    role: agent.id === coordinator ? "manager" : undefined,
  }));
}

// Names describe the office. Only the active address determines file access and recall.
function projectDirectory(
  locations: Locations,
  { agentId, project }: ChatAddress,
) {
  function describe(path: string) {
    return {
      name: basename(path),
      access: projectAccess(locations, { agentId, project: path }),
    };
  }

  const current = locations.projects.includes(project)
    ? describe(project)
    : null;
  const others = locations.projects
    .filter((path) => path !== project)
    .map(describe)
    .filter(({ access }) => access !== "none");
  const mode = project === computerSpace(agentId) ? "computer" : "private";
  return { mode: current ? "project" : mode, current, others };
}

function resumeContext(
  store: WorkspaceStore,
  request: SendRequest,
  job?: TicketJob,
) {
  const recovery = job?.recovery;
  if (!recovery) return undefined;
  const { reason, lastStep, review } = recovery;
  let changedFiles: string[] | undefined;
  if (job.ticket.chat && job.ticket.chat.project !== request.project)
    return { reason };
  if (review) {
    try {
      changedFiles = store.conversations
        .review(request, review.turnId)
        .files.slice(0, 20)
        .map((file) => file.path);
    } catch {
      // A missing diff must not prevent recovery after a crash.
    }
  }
  return { reason, lastStep, changedFiles, summary: review?.summary };
}

function planContext(
  store: WorkspaceStore,
  request: SendRequest,
  selection: Map<string, Ticket>,
  source?: string | null,
) {
  if (!source) return {};
  const siblings = store.work.tickets
    .forPlan(source)
    .filter(
      (item) => sameProject(item.project, request.project) && !item.approval,
    );
  if (siblings.length < 2) return {};
  for (const ticket of siblings) selection.set("TASK-" + ticket.id, ticket);
  const guidance = ownerGuidance(siblings).slice(0, 10);
  return {
    planTickets: displayTickets(siblings, (id) =>
      store.work.tickets.get(id),
    ).map((ticket) => ({
      ...ticketSummary(ticket),
      ...(guidance.length &&
      ticket.creatorId === request.agentId &&
      ["todo", "waiting", "backlog"].includes(ticket.status)
        ? { description: ticket.description }
        : {}),
    })),
    guidance,
  };
}

function assignmentContext(
  store: WorkspaceStore,
  request: SendRequest,
  locations: Locations,
  selection: Map<string, Ticket>,
  provider: Provider,
  job?: Job,
) {
  if (job?.kind === "consultation") {
    const { ticket } = job;
    return {
      mode: job.kind,
      work: {
        consultation: {
          ...ticketSummary(ticket),
          description: ticket.description,
          activity: ticket.activity,
          questions: ticket.questions,
          planning: store.conversations.planningContext(ticket.source, request),
        },
      },
    };
  }
  const team = store.office().assignments;
  const coordinator = officeManager(team).id;
  const assigned = job?.kind === "ticket" ? job : undefined;
  const visible = (ticket: Ticket) =>
    visibleInProject(ticket, request.project) ||
    ticket.id === assigned?.ticket.id ||
    Boolean(assigned?.inputs?.some((input) => input.id === ticket.id));
  const tickets = store.work.tickets;
  // Reports cannot page through the board. Interactive tools can find older tickets.
  const limit = job?.kind === "report" ? 100 : ticketLimits.proposals;
  const { items, count } = tickets.index(request.project, limit);
  const lookup = (id: number) => tickets.get(id);
  const indexed = displayTickets(items, lookup);
  if (job?.kind === "report") {
    const { ticket } = job;
    return {
      mode: job.kind,
      work: {
        roster: roster(team, locations, request.project),
        ...planContext(store, request, selection, ticket.source),
        result: {
          ...ticketSummary(ticket),
          description: ticket.description,
          activity: ticket.activity,
          text: store.conversations.ticketOutput(ticket),
        },
        planning: store.conversations.planningContext(ticket.source, request),
        plan: indexed.map(ticketSummary),
        canPlan: !ticket.followUpOf,
      },
    };
  }
  const referenced = referencedTickets(
    store,
    assigned
      ? {
          ...request,
          text: [assigned.ticket.description, assigned.message?.text].join(
            "\n",
          ),
        }
      : request,
    visible,
  );
  const details = displayTickets(referenced, lookup).map((ticket) => {
    const detail = ticketDetails(ticket);
    const message =
      assigned?.ticket.id === ticket.id ? assigned.message : undefined;
    if (assigned)
      detail.activity = ticket.activity?.filter(
        (entry) => entry.kind !== "queued" && entry.at !== message?.at,
      );
    return {
      ...detail,
      goal: ticket.goalId ? tickets.goalName(ticket.goalId) : undefined,
    };
  });
  for (const ticket of [...items, ...referenced])
    selection.set("TASK-" + ticket.id, ticket);
  // Full text is available through explicit references and read_tickets.
  const ticketIndex = indexed.map((ticket) => ({
    ...ticketSummary(ticket),
    locked: ticketLocked(ticket),
  }));
  const manager = !job && coordinator === request.agentId;
  const flows = store.work.flows
    .list()
    .filter((flow) => canUseFlow(flow, locations, request.agentId));
  const mode: PromptMode = job?.kind ?? (manager ? "manager" : "chat");
  return {
    mode,
    flows,
    work: {
      roster: roster(team, locations, request.project),
      projects:
        !job || assigned ? projectDirectory(locations, request) : undefined,
      ...planContext(
        store,
        request,
        selection,
        assigned?.ticket.source ??
          referenced[0]?.source ??
          (!job && referenced.length === 0
            ? tickets.latestPlan(request.thread, request.project)
            : undefined),
      ),
      recovery: resumeContext(store, request, assigned),
      statuses: store.work.statuses(),
      ticketIndex,
      results: job
        ? undefined
        : tickets
            .recentResults(request.thread, request.project, provider)
            .filter(visible)
            .map(ticketUpdates),
      ticketCount: count,
      details,
      inputs:
        job?.kind === "ticket" && job.inputs?.length
          ? job.inputs.filter(visible).map((ticket) => ({
              ...ticketSummary(ticket),
              id: ticket.id,
              result: store.conversations.ticketOutput(ticket),
            }))
          : undefined,
      workflows: flows.map(
        ({ id, name, schedule, minutes, time, next, steps, needsReview }) => ({
          needsReview,
          id,
          name,
          schedule,
          minutes,
          time,
          next,
          stepCount: steps.length,
        }),
      ),
      workflowState:
        job && "run" in job
          ? (job.run.pendingState ?? job.flow.state)
          : undefined,
      previousOutput: job && "run" in job ? previousOutput(job) : undefined,
    },
  };
}

export function prepareTurn(
  store: WorkspaceStore,
  dataDir: string,
  agent: Agent,
  request: SendRequest,
  job?: Job,
) {
  const locations = store.locations();
  const allowed = [request.project];
  const provider = agent.provider ?? defaultProvider;
  const selected = new Set(request.fileIds);
  const readableFiles: string[] = [];
  const attachedFiles: { name: string; path: string }[] = [];
  const earlierFiles: typeof attachedFiles = [];
  const images = [];
  for (const file of store.conversations.sentFiles(
    request.thread,
    allowed,
    provider,
  )) {
    const path = storedFilePath(dataDir, file);
    readableFiles.push(path);
    const entry = { name: file.name, path };
    if (selected.has(file.id)) {
      attachedFiles.push(entry);
      const mediaType = imageMediaType(path);
      if (mediaType) images.push({ path, mediaType });
    } else earlierFiles.push(entry);
  }

  const selection = new Map<string, Ticket>();
  const assignment = assignmentContext(
    store,
    request,
    locations,
    selection,
    provider,
    job,
  );
  const { mode, work } = assignment;
  const memories = store.memory.recall(
    request,
    job && "ticket" in job
      ? [job.ticket.title, job.ticket.description, request.text].join("\n")
      : request.text,
  );
  const { name, jobTitle, instructions } = agent;
  return {
    mode,
    selection,
    flows: assignment.flows ?? [],
    statuses: store.work.statuses(),
    readableFiles,
    images,
    prompt(
      workspace: RunWorkspace,
      after?: string | null,
      toolResults?: unknown[],
      retry?: Pick<Turn, "status" | "review">,
    ) {
      const history = store.conversations.handoff(
        request.thread,
        after,
        allowed,
      );
      const projectFiles = locations.projects.includes(request.project);
      const providerTools = usesProviderTools(workspace);

      return renderPrompt(mode, {
        cli: { provider, providerTools },
        name,
        jobTitle,
        instructions: instructions || undefined,
        work,
        toolResults,
        retry,
        sharedDirectory: workspace.sharedDirectory,
        projectFiles,
        skills: skillContext(agent, {
          providerTools,
          project: projectFiles,
          files: attachedFiles.length > 0,
          images: images.length > 0,
          desktop: Boolean(
            workspace.desktop && !workspace.readOnly && !workspace.consultation,
          ),
        }),
        worktree: workspace.worktree?.branch,
        readOnly: Boolean(workspace.readOnly),
        previousActions: !job
          ? store.conversations.interruptedActions(request)
          : undefined,
        previousOfficeResult: after
          ? store.conversations.officeResult(request.thread, after)
          : undefined,
        memories,
        attachedFiles: attachedFiles.length ? attachedFiles : undefined,
        earlierFiles:
          history.length && earlierFiles.length ? earlierFiles : undefined,
        conversationHandoff: history.length ? history : undefined,
        user:
          job && "ticket" in job
            ? (job.message?.text ?? `TASK-${job.ticket.id}`)
            : request.text,
      });
    },
  };
}
