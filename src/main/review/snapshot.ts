import { constants } from "node:fs";
import { open, readdir, realpath, lstat } from "node:fs/promises";
import { homedir } from "node:os";
import { join, parse, resolve } from "node:path";
import { isUtf8 } from "node:buffer";
import { createHash } from "node:crypto";
import ignore from "ignore";

const fileLimit = 192 * 1024;
const snapshotLimit = 32 * 1024 * 1024;
const entryLimit = 12000;
const excluded =
  /^(?:\.git|\.svn|\.hg|\.cache|\.venv|\.next|\.turbo|\.pnpm-store|\.ssh|\.aws|\.gnupg|node_modules|__pycache__|coverage|dist|target|build|out|vendor|\.DS_Store)$/i;
const privateName =
  /^(?:\.env(?:\..*)?|\.netrc|\.npmrc|\.pypirc|credentials(?:\..*)?|secrets?(?:\..*)?|id_(?:rsa|ed25519)|.*\.(?:pem|p12|pfx|key|sqlite(?:-wal|-shm)?|db))$/i;

type Entry = (
  | { kind: "text"; text: string }
  | { kind: "binary" | "large"; fingerprint: string }
) & { stamp: string };

export interface Snapshot {
  entries: Map<string, Entry>;
  ignored: Set<string>;
  partial: boolean;
}

type Ignored = (path: string) => boolean;

// Only regular files under the selected root. Avoid following a symlink
// installed between directory enumeration and opening a file.
async function readEntry(
  path: string,
  budget: { remaining: number },
  previous?: Entry,
): Promise<Entry> {
  const info = await lstat(path, { bigint: true });
  if (!info.isFile() || info.nlink !== 1n)
    throw new Error("Not a workspace file");
  const stamp = [
    info.dev,
    info.ino,
    info.size,
    info.ctimeNs,
    info.mtimeNs,
  ].join(":");
  if (previous?.stamp === stamp) return previous;
  if (info.size > fileLimit || info.size > budget.remaining)
    return { kind: "large", stamp, fingerprint: stamp };
  const file = await open(
    path,
    constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
  );
  try {
    const stat = await file.stat();
    if (
      !stat.isFile() ||
      stat.nlink !== 1 ||
      stat.ino !== Number(info.ino) ||
      (await realpath(path)) !== path
    )
      throw new Error("Not a workspace file");
    if (stat.size > fileLimit || stat.size > budget.remaining)
      return { kind: "large", stamp, fingerprint: stamp };
    budget.remaining -= stat.size;
    const buffer = Buffer.alloc(stat.size);
    if ((await file.read(buffer)).bytesRead !== stat.size)
      throw new Error("File changed during capture");
    if (buffer.includes(0) || !isUtf8(buffer))
      return {
        kind: "binary",
        stamp,
        fingerprint: createHash("sha256").update(buffer).digest("hex"),
      };
    return { kind: "text", stamp, text: buffer.toString("utf8") };
  } finally {
    await file.close();
  }
}

export async function snapshot(
  directory: string,
  { signal, previous }: { signal?: AbortSignal; previous?: Snapshot } = {},
): Promise<Snapshot> {
  const root = await realpath(directory);
  if (root !== directory || root === parse(root).root || root === homedir())
    throw new Error("Workspace too broad");
  const entries = new Map<string, Entry>();
  const ignored = new Set<string>();
  const budget = { remaining: snapshotLimit };
  const deadline = Date.now() + 2200;
  let partial = false;
  let visited = 0;

  async function visit(prefix: string, parentIgnores: Ignored) {
    const folder = resolve(root, prefix);
    if ((await realpath(folder)) !== folder)
      throw new Error("Workspace path changed");
    const items = await readdir(folder, { withFileTypes: true });
    let ignores = parentIgnores;
    if (items.some((item) => item.name === ".gitignore" && item.isFile())) {
      const file = await readEntry(join(folder, ".gitignore"), budget);
      if (file.kind !== "text") throw new Error("Cannot read ignore rules");
      const rules = ignore().add(file.text);
      ignores = (path) =>
        parentIgnores(path) || rules.ignores(path.slice(prefix.length));
    }
    const files: string[] = [];
    const folders: string[] = [];
    for (const item of items) {
      if (++visited > entryLimit) {
        partial = true;
        break;
      }
      if (excluded.test(item.name) || privateName.test(item.name)) continue;
      const path = prefix + item.name;
      if (ignores(item.isDirectory() ? path + "/" : path)) ignored.add(path);
      else if (item.isDirectory()) folders.push(path + "/");
      else if (item.isFile()) files.push(path);
    }
    for (let i = 0; i < files.length; i += 16) {
      if (signal?.aborted || Date.now() > deadline) {
        partial = true;
        return;
      }
      await Promise.all(
        files.slice(i, i + 16).map(async (path) => {
          try {
            entries.set(
              path,
              await readEntry(
                join(root, path),
                budget,
                previous?.entries.get(path),
              ),
            );
          } catch {
            partial = true;
          }
        }),
      );
    }
    for (const path of folders) {
      if (visited >= entryLimit || signal?.aborted || Date.now() > deadline) {
        partial = true;
        return;
      }
      await visit(path, ignores);
    }
  }

  await visit("", () => false);
  return { entries, ignored, partial };
}
