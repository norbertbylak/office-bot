import {
  isProvider,
  validModelId,
  type ModelSelection,
  type Provider,
} from "../chat/providers";
import type { SpecialistId } from "./specialists";

export interface Agent {
  id: string;
  name: string;
  provider?: Provider;
  model?: ModelSelection;
  role?: "manager";
  specialist?: SpecialistId;
  jobTitle?: string;
  instructions?: string;
}

// Reserved for the human in ticket assignments and mentions, never a worker.
export const officeOwnerId = "me";

export const mira = {
  id: "mira",
  name: "Mira",
  role: "manager",
} as const satisfies Agent;

export function createOffice(): Office {
  return changeOffice(
    { teams: ["left"], assignments: [] },
    { type: "addAgent", agent: mira, teamId: "left" },
  );
}

export function withoutAgent(office: Office, id: string): Office {
  const assignments = office.assignments.filter(({ agent }) => agent.id !== id);
  if (
    id === mira.id ||
    assignments.length === office.assignments.length ||
    !assignments.length
  )
    throw new Error("Cannot remove agent");
  const removed = office.assignments.find(({ agent }) => agent.id === id)!;
  return {
    ...office,
    assignments,
    removedNames: { ...office.removedNames, [id]: removed.agent.name },
  };
}

export function restoreManager(office: Office): Office {
  const seat = office.assignments.find((entry) => entry.agent.id === mira.id);
  if (!seat || (seat.agent.name === mira.name && seat.agent.role === mira.role))
    return office;
  return {
    ...office,
    assignments: office.assignments.map((entry) =>
      entry === seat ? { ...entry, agent: { ...entry.agent, ...mira } } : entry,
    ),
  };
}

export interface Assignment {
  agent: Agent;
  teamId: string;
  avatarIndex: number;
  bay: number;
  slot: number;
}

export interface Office {
  removedNames?: Record<string, string>;
  teams: readonly string[];
  assignments: readonly Assignment[];
}

export function officeManager(team: readonly Assignment[]) {
  const manager = team.find(({ agent }) => agent.role === "manager") ?? team[0];
  if (!manager) throw new Error("Empty office");
  return manager.agent;
}

export interface AgentProfile {
  specialist?: SpecialistId;
  jobTitle?: string;
  instructions?: string;
  name: string;
  avatarIndex: number;
}

export type OfficeCommand =
  | { type: "selectProvider"; agentId: string; provider: Provider }
  | {
      type: "selectModel";
      agentId: string;
      provider: Provider;
      model: ModelSelection;
    }
  | { type: "addAgent"; agent: Agent; teamId: string; avatarIndex?: number }
  | { type: "editAgent"; agentId: string; profile: AgentProfile };

export const profileLimits = {
  agentName: 60,
  jobTitle: 80,
  instructions: 8_000,
} as const;

function validateInstructions(value: string) {
  if (value.length > profileLimits.instructions)
    throw new Error("Instructions too long");
  return value.trim();
}

function setJobTitle(agent: Agent, title: string) {
  if (
    typeof title !== "string" ||
    title.length > profileLimits.jobTitle ||
    /[\r\n]/.test(title)
  )
    throw new Error("Invalid job title");
  if (title.trim()) agent.jobTitle = title.trim();
  else delete agent.jobTitle;
}

export const seatsPerBay = 4;

/** Allocate logical seats. The renderer owns distances, models and camera position. */
function seatFor(assignments: readonly Assignment[], teamId: string) {
  const occupied = Map.groupBy(assignments, (seat) => seat.bay);
  const bays = [...occupied.keys()].sort((a, b) => a - b);
  for (const bay of bays) {
    const seats = occupied.get(bay)!;
    if (seats[0]?.teamId !== teamId || seats.length === seatsPerBay) continue;
    for (let slot = 0; slot < seatsPerBay; slot++) {
      if (!seats.some((seat) => seat.slot === slot)) return { bay, slot };
    }
  }
  let bay = 0;
  while (occupied.has(bay)) bay++;
  return { bay, slot: 0 };
}

function validAvatar(index: number) {
  return Number.isSafeInteger(index) && index >= 0;
}

export class DuplicateAgentName extends Error {}

function nameKey(name: string) {
  return name.trim().normalize("NFKC").toLowerCase();
}

export function nameTaken(
  team: readonly Assignment[],
  name: string,
  exceptId?: string,
) {
  const key = nameKey(name);
  if (key === nameKey(mira.name)) return exceptId !== mira.id;
  return team.some(
    ({ agent }) => agent.id !== exceptId && nameKey(agent.name) === key,
  );
}

export function changeOffice(office: Office, command: OfficeCommand): Office {
  if (command.type === "selectProvider") {
    if (!isProvider(command.provider)) throw new Error("Invalid provider");
    return {
      ...office,
      assignments: office.assignments.map((entry) => {
        if (
          entry.agent.id !== command.agentId ||
          entry.agent.provider === command.provider
        )
          return entry;
        const agent = { ...entry.agent, provider: command.provider };
        delete agent.model;
        return { ...entry, agent };
      }),
    };
  }
  if (command.type === "selectModel") {
    const { provider, model } = command;
    if (
      !isProvider(provider) ||
      !validModelId(model.id) ||
      typeof model.effort !== "string" ||
      !/^[a-z]{0,16}$/.test(model.effort) ||
      typeof model.fast !== "boolean"
    ) {
      throw new Error("Invalid model selection");
    }
    return {
      ...office,
      assignments: office.assignments.map((entry) =>
        entry.agent.id === command.agentId
          ? { ...entry, agent: { ...entry.agent, provider, model } }
          : entry,
      ),
    };
  }
  if (command.type === "editAgent") {
    const { avatarIndex } = command.profile;
    const name =
      command.agentId === mira.id ? mira.name : command.profile.name.trim();
    const current = office.assignments.find(
      ({ agent }) => agent.id === command.agentId,
    );
    if (!current || !name || !validAvatar(avatarIndex)) return office;
    if (nameTaken(office.assignments, name, command.agentId))
      throw new DuplicateAgentName(name);
    const agent: Agent = {
      ...current.agent,
      name,
    };
    if (command.profile.jobTitle !== undefined)
      setJobTitle(agent, command.profile.jobTitle);
    if (command.profile.instructions !== undefined) {
      agent.instructions = validateInstructions(command.profile.instructions);
    }
    if (
      current.avatarIndex === avatarIndex &&
      current.agent.name === name &&
      current.agent.jobTitle === agent.jobTitle &&
      (agent.instructions ?? "") === (current.agent.instructions ?? "")
    )
      return office;
    return {
      ...office,
      assignments: office.assignments.map((entry) =>
        entry === current ? { ...entry, agent, avatarIndex } : entry,
      ),
    };
  }
  const { teamId } = command;
  if (command.type !== "addAgent" || !office.teams.includes(teamId)) {
    return office;
  }
  const { assignments } = office;

  const { agent } = command;
  const name = agent.name.trim();
  if (
    (command.avatarIndex !== undefined && !validAvatar(command.avatarIndex)) ||
    !agent.id.trim() ||
    agent.id === officeOwnerId ||
    Object.hasOwn(office.removedNames ?? {}, agent.id) ||
    !name ||
    assignments.some((a) => a.agent.id === agent.id)
  ) {
    return office;
  }
  if (nameTaken(assignments, name, agent.id))
    throw new DuplicateAgentName(name);
  const assignment: Assignment = {
    agent: agent.id === mira.id ? { ...agent, ...mira } : { ...agent, name },
    teamId,
    avatarIndex: command.avatarIndex ?? assignments.length,
    ...seatFor(assignments, teamId),
  };
  if (agent.instructions !== undefined)
    assignment.agent.instructions = validateInstructions(agent.instructions);
  if (agent.jobTitle !== undefined)
    setJobTitle(assignment.agent, agent.jobTitle);
  return { ...office, assignments: [...assignments, assignment] };
}
