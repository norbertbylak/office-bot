import {
  agentPolicy,
  type ExecutionPolicy,
  type ExecutionChange,
  type ExecutionSettings,
} from "./execution";

export interface ChatAddress {
  thread?: string;
  project: string;
  agentId: string;
}

export interface ThreadAddress extends ChatAddress {
  thread: string;
}

export function privateSpace(agentId: string) {
  return "private:" + agentId;
}

export function computerSpace(agentId: string) {
  return "computer:" + agentId;
}

export interface Locations {
  projects: string[];
  selected: Record<string, string>;
  policies: Record<string, ProjectPolicy>;
  execution: ExecutionSettings;
}

export const levels = ["write", "read", "none"] as const;
export type AccessLevel = (typeof levels)[number];

export interface ProjectPolicy {
  team: AccessLevel;
  overrides: Record<string, AccessLevel>;
}

export type AccessChange =
  | ExecutionChange
  | { kind: "team"; project: string; level: AccessLevel }
  | {
      kind: "agent";
      project: string;
      agentId: string;
      level: AccessLevel | null;
    };

export type AccessDecision = "once" | "always" | "deny";

export type OperationKind = "command" | "file" | "permissions" | "tool";

export type Confirmation =
  | "removeFlow"
  | "removeMemory"
  | "replaceStatuses"
  | "readInstructions"
  | "editInstructions"
  | "purchase";
export type AccessDetails = {
  targetId: string;
  question: string;
  confirmation?: Confirmation;
  turnId: string;
} & (
  | {
      operation: OperationKind | "deleteTickets" | "officeAction";
      temporary: true;
      level?: never;
    }
  | { operation?: never; temporary: boolean; level: "read" | "write" }
);
export type AccessRequest = ThreadAddress & AccessDetails & { id: string };
export function projectAccess(
  locations: Locations,
  { agentId, project }: ChatAddress,
): AccessLevel {
  if (project === privateSpace(agentId)) return "write";
  if (project === computerSpace(agentId))
    return executionPolicy(locations, agentId).fullAccess ? "write" : "none";
  const policy = locations.policies[project];
  return policy?.overrides[agentId] ?? policy?.team ?? "none";
}

export function projectForPeer(
  { agentId, project }: ChatAddress,
  targetId: string,
) {
  return project === privateSpace(agentId) || project === computerSpace(agentId)
    ? privateSpace(targetId)
    : project;
}

// An unrestricted process could also access a different, restricted project.
export function hasRestrictedFolders({ policies }: Locations, agentId: string) {
  return Object.values(policies).some(
    (policy) => (policy.overrides[agentId] ?? policy.team) !== "write",
  );
}

export function executionPolicy(
  locations: Locations,
  agentId: string,
): ExecutionPolicy {
  const policy = agentPolicy(locations.execution, agentId);
  return hasRestrictedFolders(locations, agentId)
    ? { ...policy, fullAccess: false, computerUse: false }
    : policy;
}
