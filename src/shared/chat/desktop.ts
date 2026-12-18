export const desktopOperations = [
  "selectProject",
  "addProject",
  "addSharedFiles",
  "chooseFiles",
  "removeAgent",
  "createWorkspace",
  "renameWorkspace",
  "switchWorkspace",
  "removeWorkspace",
  "language",
  "projectAccess",
  "fullAccess",
  "computerUse",
  "automatic",
] as const;

export interface DesktopAction {
  action: (typeof desktopOperations)[number];
  target: string;
  value: string;
  project: string;
}
