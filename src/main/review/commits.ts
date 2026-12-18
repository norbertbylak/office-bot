import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { promisify } from "node:util";
import type { FileChange, ReviewCommit, TurnReview } from "#shared/chat/review";

const execute = promisify(execFile);

// A live repo can change long after a turn. Only compare object IDs, never
// fetch or render new content in place of the saved review.
async function git(directory: string, args: string[]) {
  const { stdout } = await execute(
    "git",
    [
      "--no-optional-locks",
      "--no-replace-objects",
      "-c",
      "core.fsmonitor=false",
      ...args,
    ],
    {
      cwd: directory,
      timeout: 1500,
      maxBuffer: 512 * 1024,
      env: {
        ...process.env,
        GIT_ALLOW_PROTOCOL: "",
        GIT_NO_LAZY_FETCH: "1",
        GIT_TERMINAL_PROMPT: "0",
      },
    },
  );
  return stdout;
}

function matchesBlob(file: FileChange, side: "before" | "after", id: string) {
  const before = side === "before";
  if (file.status === (before ? "created" : "deleted")) return /^0+$/.test(id);
  const omit = before ? "addition" : "deletion";
  const text = file.blocks
    .filter((block) => block.kind !== omit)
    .map((block) => block.text)
    .join("");
  return (
    createHash(id.length === 64 ? "sha256" : "sha1")
      .update("blob " + Buffer.byteLength(text) + "\0")
      .update(text)
      .digest("hex") === id
  );
}

async function matchCommit(
  directory: string,
  id: string,
  files: Map<string, FileChange>,
): Promise<ReviewCommit> {
  const raw = await git(directory, [
    "diff-tree",
    "--root",
    "--no-commit-id",
    "--no-renames",
    "--no-ext-diff",
    "--no-textconv",
    "-r",
    "--raw",
    "--no-abbrev",
    "--relative",
    "-z",
    id,
    "--",
    ".",
  ]);
  const records = raw.split("\0");
  const paths: string[] = [];
  let partial = false;
  for (let i = 0; i + 1 < records.length; i += 2) {
    const [, , before, after] = records[i]!.split(" ");
    const file = files.get(records[i + 1]!);
    if (
      !file ||
      file.unavailable ||
      !before ||
      !after ||
      !matchesBlob(file, "before", before) ||
      !matchesBlob(file, "after", after)
    ) {
      partial = true;
      continue;
    }
    paths.push(file.path);
  }
  return { id, paths, partial };
}

// A matching timestamp alone never implies authorship. Mixed edits to a file
// remain in the folder view unless both sides match one commit exactly.
export async function reviewCommits(
  directory: string,
  review: TurnReview,
  started: number,
  finished: number,
): Promise<ReviewCommit[]> {
  if (!review.files.length || !started || !finished) return [];
  try {
    const log = await git(directory, [
      "log",
      "--no-show-signature",
      "--no-merges",
      "--format=%H",
      "-8",
      "--since=@" + Math.floor(started / 1000),
      "--until=@" + Math.floor(finished / 1000),
      "--",
      ".",
    ]);
    const ids = log
      .split("\n")
      .filter((id) => /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(id));
    const files = new Map(review.files.map((file) => [file.path, file]));
    const commits = await Promise.all(
      ids.map((id) => matchCommit(directory, id, files)),
    );
    return commits.filter((commit) => commit.paths.length > 0);
  } catch {
    // Non-repositories, missing Git and oversized histories retain the local diff.
    return [];
  }
}
