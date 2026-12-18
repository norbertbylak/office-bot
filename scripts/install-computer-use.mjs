import { Buffer } from "node:buffer";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import {
  chmod,
  mkdir,
  mkdtemp,
  readFile,
  rename,
  rm,
  writeFile,
} from "node:fs/promises";
import { join } from "node:path";
import process from "node:process";

const version = "0.69.1";
const archiveSha =
  "c939810611df5f59b8c6eea485785856437cc727dceec588a97eab3794b5e76d";
const binarySha =
  "df37ce1c8aa5c4bf2030aa3f5604a2721650a2cb03705bf794da13752b556d1b";
const directory = ".cache/computer-use";
const binary = join(directory, "cua-driver");

function digest(data) {
  return createHash("sha256").update(data).digest("hex");
}

async function install() {
  const current = await readFile(binary).catch(() => null);
  if (current && digest(current) === binarySha) return chmod(binary, 0o755);
  await mkdir(directory, { recursive: true });
  const staging = await mkdtemp(join(directory, "install-"));
  try {
    const url = `https://github.com/trycua/cua/releases/download/cua-driver-rs-v${version}/cua-driver-rs-${version}-darwin-universal-binary.tar.gz`;
    const response = await globalThis.fetch(url, {
      signal: globalThis.AbortSignal.timeout(120000),
    });
    if (!response.ok)
      throw new Error("Computer Use download failed: " + response.status);
    const archive = Buffer.from(await response.arrayBuffer());
    if (digest(archive) !== archiveSha)
      throw new Error("Invalid Computer Use archive");
    const path = join(staging, "driver.tgz");
    await writeFile(path, archive);
    execFileSync("/usr/bin/tar", ["-xzf", path, "-C", staging, "cua-driver"]);
    const file = join(staging, "cua-driver");
    if (digest(await readFile(file)) !== binarySha)
      throw new Error("Invalid Computer Use binary");
    await chmod(file, 0o755);
    await rename(file, binary);
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
}

if (process.platform === "darwin") await install();
