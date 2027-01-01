import { ticketBranch } from "../workspace/ticket-worktree";
import { skills, toolsForSkills, type SkillTool } from "#shared/office/skills";
import { recommendations, specialists } from "#shared/office/specialists";
import { ticketSummary } from "../tools/ticket-summary";
import { supportsToolLoop } from "../tools/registry";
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
import { sameProject } from "#shared/work/dependencies";
import {
  ticketLimits,
  visibleInProject,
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
import type { PromptMode } from "./prompts/render";
import { assignmentPrompt } from "./provider-exchange";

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

interface SkillInputs {
  providerTools?: boolean;
  project: boolean;
  files?: boolean;
  images?: boolean;
}

const toolGuidance: Record<SkillTool, string> = {
  files:
    "Read the supplied attachments by their listed paths. Cite file names and locations.",
  images:
    "Inspect the attached images directly. Match screen states before comparing.",
  project:
    "Inspect the selected project with the provider's file or shell tools within the current permissions.",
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
  source: string | null | undefined,
  shown: { key: string; description?: string }[],
) {
  if (!source) return {};
  const siblings = store.work.tickets
    .forPlan(source)
    .filter(
      (item) => sameProject(item.project, request.project) && !item.approval,
    );
  if (siblings.length < 2) return {};
  const guidance = ownerGuidance(siblings).slice(0, 10);
  const summary = ticketSummary(store.work.tickets, siblings);
  const listed = new Map(shown.map((item) => [item.key, item]));
  return {
    planTickets: siblings.map((ticket) => {
      const key = "TASK-" + ticket.id;
      selection.set(key, ticket);
      const entry = listed.get(key);
      const needsDescription =
        guidance.length > 0 &&
        ticket.creatorId === request.agentId &&
        ["todo", "waiting", "backlog"].includes(ticket.status) &&
        entry?.description === undefined;
      return {
        ...(entry ? { key } : summary(ticket)),
        description: needsDescription ? ticket.description : undefined,
      };
    }),
    guidance: guidance.length ? guidance : undefined,
  };
}

// Keep timeline authors and dates even when the full result is already in
// work.inputs or work.result. An edited comment is an independent record.
function resultActivity(ticket: Ticket, result?: string) {
  return ticket.activity?.map((entry) =>
    result && entry.kind === "result" && entry.text === result
      ? { ...entry, text: undefined, resultOf: "TASK-" + ticket.id }
      : entry,
  );
}

function assignmentContext(
  store: WorkspaceStore,
  request: SendRequest,
  locations: Locations,
  selection: Map<string, Ticket>,
  provider: Provider,
  job?: Job,
  mobile = false,
) {
  const tickets = store.work.tickets;
  if (job?.kind === "consultation") {
    const { ticket } = job;
    const summary = ticketSummary(tickets);
    return {
      mode: job.kind,
      work: {
        consultation: {
          ...summary(ticket),
          description: ticket.description,
          activity: ticket.activity,
          questions: ticket.questions,
          planning: store.conversations.planningContext(ticket.source, request),
        },
      },
    };
  }
  const team = store.office().assignments;
  const assigned = job?.kind === "ticket" ? job : undefined;
  const visible = (ticket: Ticket) =>
    visibleInProject(ticket, request.project) ||
    ticket.id === assigned?.ticket.id ||
    Boolean(assigned?.inputs?.some((input) => input.id === ticket.id));
  const mode: PromptMode =
    job?.kind ??
    (mobile
      ? "mobile"
      : officeManager(team).id === request.agentId
        ? "manager"
        : "chat");
  // Keep the original revisions for tool calls even when the worker only
  // needs its own plan and references in the prompt.
  const index = supportsToolLoop(mode)
    ? tickets.index(request.project, ticketLimits.proposals)
    : undefined;
  const summary = ticketSummary(tickets, index?.items);
  if (job?.kind === "report") {
    const { ticket } = job;
    const plan = ticket.followUpOf
      ? undefined
      : tickets.index(request.project, 100).items.map(summary);
    const text = store.conversations.ticketOutput(ticket);
    const result = {
      ...summary(ticket),
      description: ticket.description,
      activity: resultActivity(ticket, text),
      text,
    };
    return {
      mode: job.kind,
      work: {
        roster: roster(team, locations, request.project),
        ...planContext(store, request, selection, ticket.source, [
          ...(plan ?? []),
          result,
        ]),
        result,
        planning: store.conversations.planningContext(ticket.source, request),
        plan,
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
  function ticketUpdates(ticket: Ticket) {
    return {
      ...summary(ticket),
      reportState: ticket.report?.state,
      reportFailure:
        ticket.report?.state === "failed" ? ticket.report.reason : undefined,
      report:
        ticket.report?.state === "sent"
          ? ticket.report.text.slice(0, 2000)
          : undefined,
    };
  }

  const inputs = assigned?.inputs?.filter(visible).map((ticket) => ({
    ...(referenced.some(({ id }) => id === ticket.id)
      ? { key: "TASK-" + ticket.id }
      : summary(ticket)),
    id: ticket.id,
    result: store.conversations.ticketOutput(ticket),
  }));
  const details = referenced.map((ticket) => {
    const result = inputs?.find(({ id }) => id === ticket.id)?.result;
    const message =
      assigned?.ticket.id === ticket.id ? assigned.message : undefined;
    const activity = assigned
      ? resultActivity(ticket, result)?.filter(
          (entry) => entry.kind !== "queued" && entry.at !== message?.at,
        )
      : ticket.activity;
    return {
      ...ticketUpdates(ticket),
      lastUpdate:
        result === ticket.note ||
        activity?.some((entry) => entry.text === ticket.note)
          ? undefined
          : ticket.note || undefined,
      description: ticket.description,
      files: ticket.files?.length ? ticket.files : undefined,
      creatorId: ticket.creatorId ?? null,
      activity: activity?.length ? activity : undefined,
      questions: ticket.questions?.length ? ticket.questions : undefined,
    };
  });

  const step =
    job && "run" in job
      ? {
          trigger: job.run.trigger,
          runInput: job.run.input,
          workflowState: job.run.pendingState ?? job.flow.state,
          previousOutput: previousOutput(job),
        }
      : undefined;
  if (job?.kind === "approval" || job?.kind === "revision")
    return { mode: job.kind, work: { ...step, details } };

  for (const ticket of [...(index?.items ?? []), ...referenced])
    selection.set("TASK-" + ticket.id, ticket);
  const ticketIndex = assigned ? undefined : index?.items.map(summary);
  const flows = mobile
    ? []
    : store.work.flows
        .list()
        .filter((flow) => canUseFlow(flow, locations, request.agentId));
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
        [...(ticketIndex ?? []), ...(inputs ?? []), ...details],
      ),
      recovery: resumeContext(store, request, assigned),
      statuses: store.work.statuses(),
      ticketIndex,
      results: job
        ? undefined
        : tickets
            .recentResults(request.thread, request.project, provider)
            .filter(visible)
            .map((ticket) => ({
              ...ticketUpdates(ticket),
              lastUpdate: ticket.note || undefined,
            })),
      ticketCount: assigned ? undefined : index?.count,
      details: details.length ? details : undefined,
      inputs: inputs?.length ? inputs : undefined,
      workflows: flows.length
        ? flows.map(
            ({
              id,
              name,
              schedule,
              minutes,
              time,
              next,
              steps,
              needsReview,
            }) => ({
              needsReview,
              id,
              name,
              schedule,
              minutes,
              time,
              next,
              stepCount: steps.length,
            }),
          )
        : undefined,
      ...step,
    },
  };
}

export function prepareTurn(
  store: WorkspaceStore,
  dataDir: string,
  agent: Agent,
  request: SendRequest,
  job?: Job,
  mobile = false,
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
    mobile,
  );
  const { mode, work } = assignment;
  // Only surface branches in the connected repository. An input may be
  // completed on its own branch while the owner's checkout is unchanged.
  const related =
    job?.kind === "ticket" && locations.projects.includes(request.project)
      ? store.work.tickets
          .list()
          .filter(
            (item) =>
              item.id !== job.ticket.id &&
              item.project === request.project &&
              item.worktreeProject === request.project &&
              (job.ticket.dependsOn?.includes(item.id) ||
                item.status === "review" ||
                item.status === "running"),
          )
          .sort(
            (a, b) =>
              Number(!!job.ticket.dependsOn?.includes(b.id)) -
                Number(!!job.ticket.dependsOn?.includes(a.id)) || b.id - a.id,
          )
          .slice(0, 8)
      : [];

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

      return assignmentPrompt(
        mode,
        {
          cli: { provider, providerTools },
          name,
          jobTitle,
          instructions: instructions || undefined,
          sharedDirectory: workspace.sharedDirectory,
          projectFiles,
          skills: skillContext(agent, {
            providerTools,
            project: projectFiles,
            files: attachedFiles.length > 0,
            images: images.length > 0,
          }),
          worktree: workspace.worktree?.branch,
          otherTicketBranches:
            workspace.worktree && related.length
              ? related.map(({ id, title, status }) => ({
                  key: "TASK-" + id,
                  title,
                  status,
                  branch: ticketBranch(workspace.worktree!.repositoryKey, id),
                }))
              : undefined,
          readOnly: Boolean(workspace.readOnly),
        },
        work,
        memories,
        {
          toolResults,
          retry,
          previousActions: !job
            ? store.conversations.interruptedActions(request)
            : undefined,
          previousOfficeResult: after
            ? store.conversations.officeResult(request.thread, after)
            : undefined,
          attachedFiles: attachedFiles.length ? attachedFiles : undefined,
          earlierFiles:
            history.length && earlierFiles.length ? earlierFiles : undefined,
          conversationHandoff: history.length ? history : undefined,
          user:
            job && "ticket" in job
              ? (job.message?.text ?? `TASK-${job.ticket.id}`)
              : request.text,
        },
        {
          thread: request.thread,
          agentId: request.agentId,
          project: request.project,
          access: locations.policies[request.project],
        },
      );
    },
  };
}
