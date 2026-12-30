export interface WorkspaceEntry {
  id: string;
  name: string;
}

export interface Directory {
  remote?: string;
  timeZone?: string;
  current: WorkspaceEntry;
  entries: WorkspaceEntry[];
}

export type WorkspaceChange =
  | { type: "create"; name: string }
  | { type: "rename"; name: string }
  | { type: "switch"; id: string };

export const workspaceNameLimit = 48;

export function workspaceNameKey(name: string) {
  return name.trim().normalize("NFKC").toLowerCase();
}

export function nameIssue(
  directory: Directory,
  name: string,
  editing: boolean,
) {
  if (!name.trim() || name.length > workspaceNameLimit || /[\r\n\t]/.test(name))
    return "invalid";
  if (
    directory.entries.some(
      (entry) =>
        (!editing || entry.id !== directory.current.id) &&
        workspaceNameKey(entry.name) === workspaceNameKey(name),
    )
  )
    return "duplicate";
  return undefined;
}
