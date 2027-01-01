import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { lstat, mkdir, realpath } from "node:fs/promises";
import { basename, join } from "node:path";
import { promisify } from "node:util";

const execute = promisify(execFile);

async function git(cwd: string, args: string[], signal?: AbortSignal) {
  const { stdout } = await execute(
    "git",
    ["-c", "core.hooksPath=/dev/null", "-c", "core.fsmonitor=false", ...args],
    {
      cwd,
      signal,
      timeout: 60_000,
      maxBuffer: 1024 * 1024,
      env: { ...process.env, GIT_TERMINAL_PROMPT: "0", GIT_NO_LAZY_FETCH: "1" },
    },
  );
  return stdout.trim();
}

async function exists(path: string) {
  try {
    const stat = await lstat(path);
    if (stat.isSymbolicLink()) throw new Error("Unexpected worktree link");
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return false;
    throw error;
  }
}

export function ticketBranch(repositoryKey: string, ticket: number) {
  return "office-bot/" + repositoryKey + "/task-" + ticket;
}

export interface TicketCheckout {
  repositoryKey: string;
  directory: string;
  branch: string;
  gitDirectory: string;
}

// Only an explicitly connected repository root may produce a checkout.
// Walking up from a selected subdirectory would widen the project grant.
export async function ticketCheckout(
  dataDir: string,
  project: string,
  id: number,
  create: boolean,
  signal?: AbortSignal,
): Promise<TicketCheckout | undefined> {
  const root = join(await realpath(dataDir), "Worktrees");
  const key = createHash("sha256")
    .update(root)
    .update("\0")
    .update(project)
    .digest("hex")
    .slice(0, 12);
  const target = join(root, key + "-TASK-" + id);
  const branch = ticketBranch(key, id);
  const found = await exists(target);
  if (!found && !create) return;
  if (!(await exists(join(project, ".git")))) {
    if (found) throw new Error("Missing worktree source");
    return;
  }
  const common = async (directory: string) =>
    realpath(
      await git(
        directory,
        ["rev-parse", "--path-format=absolute", "--git-common-dir"],
        signal,
      ),
    );
  const gitDirectory = await common(project);

  // A .git file can point anywhere. For a linked source, require the
  // common repository to list the connected folder as a worktree too.
  const registered =
    gitDirectory === join(project, ".git") ||
    (basename(gitDirectory) === ".git" &&
      (await git(project, ["worktree", "list", "--porcelain", "-z"], signal))
        .split("\0")
        .includes("worktree " + project));
  if (!registered) throw new Error("Unregistered worktree source");

  if (!found) {
    // An empty repository has no revision to check out.
    if (!(await git(project, ["rev-parse", "--revs-only", "HEAD"], signal)))
      return;
    await mkdir(root, { recursive: true, mode: 0o700 });
    if ((await realpath(root)) !== root)
      throw new Error("Invalid worktree storage");
    await git(
      project,
      ["worktree", "add", "--quiet", "-b", branch, target, "HEAD"],
      signal,
    );
  }
  if (
    (await realpath(target)) !== target ||
    !(await exists(join(target, ".git")))
  )
    throw new Error("Invalid worktree");
  if (gitDirectory !== (await common(target)))
    throw new Error("Worktree repository changed");

  return { directory: target, branch, gitDirectory, repositoryKey: key };
}
