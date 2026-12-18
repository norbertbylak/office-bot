import { randomUUID } from "node:crypto";
import {
  copyFile,
  mkdir,
  realpath,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { basename, extname, join } from "node:path";
import type { ChatFile } from "#shared/chat/conversation";

export function storedFilePath(dataDir: string, file: ChatFile) {
  const extension = extname(file.name).toLowerCase();
  return join(
    dataDir,
    "attachments",
    file.id,
    "file" + (/^\.[a-z0-9]{1,16}$/.test(extension) ? extension : ""),
  );
}

export async function importFiles(
  dataDir: string,
  sources: (string | { name: string; read: () => Uint8Array })[],
  save: (files: ChatFile[]) => void,
) {
  const directories: string[] = [];
  try {
    const root = await realpath(dataDir);
    await mkdir(join(root, "attachments"), { recursive: true, mode: 0o700 });
    const files: ChatFile[] = [];
    for (const source of sources) {
      if (typeof source === "string" && !(await stat(source)).isFile())
        throw new Error("Select regular files");
      const file = {
        id: randomUUID(),
        name: typeof source === "string" ? basename(source) : source.name,
      };
      const directory = join(root, "attachments", file.id);
      await mkdir(directory, { mode: 0o700 });
      directories.push(directory);
      const destination = storedFilePath(root, file);
      if (typeof source === "string") await copyFile(source, destination);
      else
        await writeFile(destination, source.read(), {
          flag: "wx",
          mode: 0o600,
        });
      files.push(file);
    }
    save(files);
  } catch (error) {
    await Promise.all(
      directories.map((path) => rm(path, { recursive: true, force: true })),
    );
    throw error;
  }
}
