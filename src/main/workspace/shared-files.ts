import { constants, mkdirSync, realpathSync, statSync } from "node:fs";
import {
  writeFile,
  copyFile,
  lstat,
  open,
  opendir,
  realpath,
} from "node:fs/promises";
import { basename, extname, join } from "node:path";
import { isUtf8 } from "node:buffer";
import { imageMediaType } from "./image-media-type";
import type { SharedListing, SharedPreview } from "#shared/workspace/files";

export function sharedDirectory(dataDir: string) {
  const root = join(realpathSync(dataDir), "Shared");
  mkdirSync(root, { recursive: true, mode: 0o700 });
  if (realpathSync(root) !== root || !statSync(root).isDirectory())
    throw new Error("Shared folder unavailable");
  return root;
}

function visible(name: string) {
  return (
    !!name &&
    !name.startsWith(".") &&
    !name.includes("/") &&
    !name.includes("\\") &&
    !name.includes("\0")
  );
}

async function regularFile(root: string, key: string) {
  const parts = key.split("/");
  if (!parts.every(visible)) throw new Error("Invalid file path");
  const path = join(root, ...parts);
  const stat = await lstat(path);
  if (!stat.isFile() || stat.nlink !== 1 || (await realpath(path)) !== path)
    throw new Error("Not a shared file");
  return { path, stat };
}

export async function listSharedFiles(dataDir: string): Promise<SharedListing> {
  const root = sharedDirectory(dataDir);
  const result: SharedListing = { files: [], incomplete: false };
  const directories = [""];
  let budget = 5000;
  for (const prefix of directories) {
    const directory = join(root, prefix);
    try {
      if ((await realpath(directory)) !== directory) continue;
      for await (const entry of await opendir(directory)) {
        if (--budget < 0) return { ...result, incomplete: true };
        if (!visible(entry.name)) continue;
        const key = prefix ? prefix + "/" + entry.name : entry.name;
        if (entry.isDirectory()) directories.push(key);
        if (!entry.isFile()) continue;
        try {
          const { stat } = await regularFile(root, key);
          result.files.push({
            path: key,
            size: stat.size,
            modified: stat.mtimeMs,
          });
        } catch {
          // A writer may have moved or replaced the file during enumeration.
          result.incomplete = true;
        }
      }
    } catch (error) {
      if (!prefix) throw error;
      result.incomplete = true;
    }
  }
  return result;
}

export async function sharedFilePath(dataDir: string, key: string) {
  return (await regularFile(sharedDirectory(dataDir), key)).path;
}

const maxTextBytes = 128 * 1024;

export function filePreview(name: string, bytes: Buffer): SharedPreview {
  const image = imageMediaType(name);
  if (image)
    return {
      kind: "image",
      content: "data:" + image + ";base64," + bytes.toString("base64"),
    };
  if (bytes.length > maxTextBytes) return { kind: "large" };
  if (!isUtf8(bytes) || bytes.includes(0)) return { kind: "unsupported" };
  return {
    kind: [".md", ".markdown"].includes(extname(name).toLowerCase())
      ? "markdown"
      : "text",
    content: bytes.toString("utf8"),
  };
}

export async function readSharedBytes(
  dataDir: string,
  key: string,
  limit: number,
) {
  const { path, stat } = await regularFile(sharedDirectory(dataDir), key);
  if (stat.size > limit) return;
  const handle = await open(
    path,
    constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
  );
  try {
    const current = await handle.stat();
    if (
      current.ino !== stat.ino ||
      current.dev !== stat.dev ||
      current.size !== stat.size ||
      current.nlink !== 1 ||
      !current.isFile()
    )
      throw new Error("Shared file changed");
    const buffer = Buffer.alloc(stat.size);
    let offset = 0;
    while (offset < stat.size) {
      const { bytesRead } = await handle.read(
        buffer,
        offset,
        stat.size - offset,
        offset,
      );
      if (!bytesRead) throw new Error("Shared file changed");
      offset += bytesRead;
    }
    return buffer;
  } finally {
    await handle.close();
  }
}

export async function previewSharedFile(
  dataDir: string,
  key: string,
): Promise<SharedPreview> {
  const limit = imageMediaType(key) ? 5 * 1024 * 1024 : maxTextBytes;
  const bytes = await readSharedBytes(dataDir, key, limit);
  return bytes ? filePreview(key, bytes) : { kind: "large" };
}

export async function importSharedFiles(
  dataDir: string,
  sources: (string | { name: string; content: Buffer })[],
) {
  const root = sharedDirectory(dataDir);
  let skipped = 0;
  for (const source of sources) {
    const name = typeof source === "string" ? basename(source) : source.name;
    if (
      !visible(name) ||
      (typeof source === "string" && !(await lstat(source)).isFile())
    ) {
      skipped++;
      continue;
    }
    try {
      if (typeof source === "string")
        await copyFile(source, join(root, name), constants.COPYFILE_EXCL);
      else
        await writeFile(join(root, name), source.content, {
          flag: "wx",
          mode: 0o600,
        });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      skipped++;
    }
  }
  return skipped;
}
