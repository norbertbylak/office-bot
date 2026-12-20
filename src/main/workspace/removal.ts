import {
  existsSync,
  mkdtempSync,
  realpathSync,
  renameSync,
  rmdirSync,
} from "node:fs";
import { rm } from "node:fs/promises";
import { dirname, join, relative, isAbsolute, sep } from "node:path";

// Only move app-owned entries. A selected project never supplies a deletion path.
// Keep the originals recoverable until the SQLite transaction has committed.
export function discardAfterCommit<T>(
  root: string,
  paths: string[],
  commit: () => T,
): T {
  const base = realpathSync(root);
  const staging = mkdtempSync(join(base, ".removing-"));
  const moved: { source: string; target: string }[] = [];
  let result: T;
  try {
    for (const source of paths) {
      const path = relative(base, source);
      if (!path || path.split(sep)[0] === ".." || isAbsolute(path))
        throw new Error("Outside storage");
      if (!existsSync(source)) continue;
      if (realpathSync(dirname(source)) !== dirname(source))
        throw new Error("Storage directory changed");
      const target = join(staging, String(moved.length));
      renameSync(source, target);
      moved.push({ source, target });
    }
    result = commit();
  } catch (error) {
    for (const { source, target } of moved.reverse())
      renameSync(target, source);
    rmdirSync(staging);
    throw error;
  }
  void rm(staging, { recursive: true, force: true, maxRetries: 3 }).catch(
    (error) => console.error("Could not purge removed files", error),
  );
  return result;
}

export function workspaceFiles(root: string, id: string) {
  const base = realpathSync(root);
  // The original office shares its parent with the workspace index and Electron profile.
  if (id === "home")
    return [
      "workspace.sqlite",
      "workspace.sqlite-wal",
      "workspace.sqlite-shm",
      "workspace.sqlite-journal",
      "agents",
      "Shared",
      "attachments",
      "consultations",
      "Worktrees",
    ].map((name) => join(base, name));
  if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id))
    throw new Error("Invalid workspace ID");
  return [join(base, "workspaces", id)];
}
