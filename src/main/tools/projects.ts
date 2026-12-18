import { basename } from "node:path";
import {
  privateSpace,
  computerSpace,
  projectAccess,
  projectForPeer,
  type ChatAddress,
  type Locations,
} from "#shared/workspace/locations";

export function projectLabel(project: string, agentId: string) {
  if (project === privateSpace(agentId)) return "@private";
  if (project === computerSpace(agentId)) return "@computer";
  return basename(project);
}

// Resolve only unambiguous directory entries. A model cannot supply an arbitrary path.
export function namedProject(locations: Locations, label: string) {
  const matches = locations.projects.filter((path) => basename(path) === label);
  return matches.length === 1 ? matches[0] : undefined;
}

export function stepLocation(
  locations: Locations,
  caller: ChatAddress,
  agentId: string,
  label?: string,
) {
  if (!label) return projectForPeer(caller, agentId);
  if (label === "@private") return privateSpace(agentId);
  const project = namedProject(locations, label);
  if (
    !project ||
    projectAccess(locations, { agentId: caller.agentId, project }) !== "write"
  )
    throw new Error("Unknown or unavailable project");
  return project;
}

export function canUseFlow(
  flow: { steps: readonly ChatAddress[] },
  locations: Locations,
  agentId: string,
  write = false,
) {
  return flow.steps.every((step) => {
    if (step.project === privateSpace(step.agentId)) return true;
    if (
      step.project === computerSpace(step.agentId) &&
      step.agentId !== agentId
    )
      return false;
    const level = projectAccess(locations, { agentId, project: step.project });
    return write ? level === "write" : level !== "none";
  });
}
