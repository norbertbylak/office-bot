import {
  linkSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it, onTestFinished } from "vitest";
import {
  importSharedFiles,
  listSharedFiles,
  previewSharedFile,
  sharedDirectory,
  sharedFilePath,
} from "./shared-files";

function setup() {
  const root = mkdtempSync(join(realpathSync(tmpdir()), "office-files-"));
  onTestFinished(() => rmSync(root, { force: true, recursive: true }));
  return { root, shared: sharedDirectory(root) };
}

it("copies selected files without overwriting team edits and previews nested documents", async () => {
  const { root, shared } = setup();
  const source = join(root, "Brief.md");
  writeFileSync(source, "# Brief");
  expect(await importSharedFiles(root, [source])).toBe(0);
  writeFileSync(source, "changed");
  expect(await importSharedFiles(root, [source])).toBe(1);
  expect(await previewSharedFile(root, "Brief.md")).toEqual({
    kind: "markdown",
    content: "# Brief",
  });
  mkdirSync(join(shared, "reports"));
  writeFileSync(join(shared, "reports", "total.txt"), "91 PLN");
  writeFileSync(join(shared, ".DS_Store"), "");
  const listing = await listSharedFiles(root);
  expect(listing.files.map((file) => file.path).sort()).toEqual([
    "Brief.md",
    "reports/total.txt",
  ]);
  expect(await previewSharedFile(root, "reports/total.txt")).toEqual({
    kind: "text",
    content: "91 PLN",
  });
  writeFileSync(join(shared, "large.txt"), Buffer.alloc(200000));
  writeFileSync(join(shared, "data.bin"), Buffer.of(0, 1));
  expect(await previewSharedFile(root, "large.txt")).toEqual({ kind: "large" });
  expect(await previewSharedFile(root, "data.bin")).toEqual({
    kind: "unsupported",
  });
});

it("rejects links, parent paths and files replaced between listing and preview", async () => {
  const { root, shared } = setup();
  const outside = join(root, "other");
  mkdirSync(outside);
  const secret = join(outside, "notes.md");
  writeFileSync(secret, "private");
  const file = join(shared, "notes.md");
  writeFileSync(file, "public");
  expect((await listSharedFiles(root)).files).toHaveLength(1);
  rmSync(file);
  symlinkSync(secret, file);
  symlinkSync(outside, join(shared, "alias"));
  linkSync(secret, join(shared, "hard"));
  expect((await listSharedFiles(root)).files).toHaveLength(0);
  for (const key of [
    "notes.md",
    "alias/notes.md",
    "hard",
    "../other/notes.md",
    secret,
  ]) {
    await expect(previewSharedFile(root, key)).rejects.toThrow();
    await expect(sharedFilePath(root, key)).rejects.toThrow();
  }
  rmSync(shared, { recursive: true });
  symlinkSync(outside, shared);
  await expect(listSharedFiles(root)).rejects.toThrow();
  expect(() => sharedDirectory(root)).toThrow();
});
