import type { TFunction } from "i18next";
import {
  computerSpace,
  privateSpace,
  type ChatAddress,
} from "#shared/workspace/locations";

export function folderName(path: string) {
  return path.split(/[/\\]/).filter(Boolean).at(-1) ?? path;
}

export function workspaceLabel(
  { project, agentId }: ChatAddress,
  t: TFunction,
) {
  if (project === privateSpace(agentId)) return t("live.ownSpace");
  if (project === computerSpace(agentId)) return t("live.fullAccess");
  return folderName(project);
}
