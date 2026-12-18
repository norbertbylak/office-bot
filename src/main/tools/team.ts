import { basename } from "node:path";
import { avatarModels } from "#shared/office/avatars";
import { mira, profileLimits, type Assignment } from "#shared/office/team";
import { executionPolicy, projectAccess } from "#shared/workspace/locations";
import { providerFor } from "../providers";
import type { Provider, ProviderInfo } from "#shared/chat/providers";
import type { Session, Operation } from "./session";

type TeamTool = Operation<
  "read_agent" | "edit_agent" | "provider_info" | "select_model" | "permissions"
>;

export class TeamTools {
  private readonly info = new Map<Provider, ProviderInfo>();
  private readonly profiles = new Map<string, Assignment>();
  constructor(team: readonly Assignment[]) {
    for (const entry of team) this.profiles.set(entry.agent.id, entry);
  }
  async execute(
    tool: TeamTool,
    { store, request, changed, signal, confirm }: Session,
  ) {
    if (tool.name === "provider_info") {
      const info = await providerFor(tool.provider).readInfo(signal);
      this.info.set(tool.provider, info);
      return info;
    }
    const locations = store.locations();
    if (tool.name === "permissions") {
      return {
        defaults: locations.execution.defaults,
        projects: locations.projects
          .filter(
            (project) =>
              projectAccess(locations, {
                agentId: request.agentId,
                project,
              }) !== "none",
          )
          .map((path) => ({
            name: basename(path),
            ...locations.policies[path],
          })),
        agents: store.office().assignments.map(({ agent: { id } }) => ({
          id,
          effective: executionPolicy(locations, id),
          overrides: locations.execution.overrides[id],
        })),
      };
    }
    const { agentId } = tool;
    const entry = this.profiles.get(agentId);
    if (!entry) throw new Error("Unknown profile");
    const { agent, avatarIndex } = entry;
    if (tool.name === "read_agent") {
      if (
        tool.includeInstructions &&
        agent.instructions &&
        agentId !== request.agentId
      )
        await confirm("readInstructions", agent.name);
      const tickets = store.work.tickets
        .list()
        .filter(
          (t) =>
            t.agentId === agentId &&
            t.status !== "done" &&
            t.project === request.project,
        );
      return {
        ...agent,
        instructions: tool.includeInstructions ? agent.instructions : undefined,
        avatar: avatarModels[avatarIndex % avatarModels.length],
        busy: store.busyAgents().has(agentId),
        access: projectAccess(locations, { agentId, project: request.project }),
        openTicketsHere: tickets.length,
      };
    }
    if (tool.name === "select_model") {
      const model = this.info
        .get(tool.provider)
        ?.models.find((m) => m.id === tool.model);
      if (
        !model ||
        (tool.fast && !model.supportsFast) ||
        (tool.effort && !model.efforts.includes(tool.effort))
      )
        throw new Error("Unavailable model");
      this.check(entry, store.office().assignments);
      store.change({
        type: "selectModel",
        provider: tool.provider,
        agentId,
        model: {
          id: model.id,
          effort: tool.effort || model.defaultEffort,
          fast: tool.fast,
        },
      });
    } else {
      const name = tool.displayName?.trim() ?? agent.name;
      if (
        !name ||
        name.length > profileLimits.agentName ||
        /[\r\n]/.test(name) ||
        (agentId === mira.id && name !== mira.name) ||
        (tool.instructions?.length ?? 0) > profileLimits.instructions
      )
        throw new Error("Invalid profile");
      if (tool.instructions !== null)
        await confirm(
          "editInstructions",
          agent.name + "\n" + tool.instructions,
        );
      this.check(entry, store.office().assignments);
      store.change({
        type: "editAgent",
        agentId,
        profile: {
          name,
          avatarIndex:
            tool.avatar === null
              ? avatarIndex
              : avatarModels.indexOf(tool.avatar),
          ...(tool.jobTitle !== null && { jobTitle: tool.jobTitle }),
          ...(tool.instructions !== null && {
            instructions: tool.instructions,
          }),
        },
      });
    }
    changed("team");
    const saved = store
      .office()
      .assignments.find((a) => a.agent.id === agentId)!;
    this.profiles.set(agentId, saved);
    return { saved: saved.agent.name, agentId };
  }
  private check(snapshot: Assignment, team: readonly Assignment[]) {
    const current = team.find((entry) => entry.agent.id === snapshot.agent.id);
    if (JSON.stringify(current) !== JSON.stringify(snapshot))
      throw new Error("Profile changed");
  }
}
