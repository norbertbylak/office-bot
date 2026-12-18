import assert from "node:assert/strict";
import { lstatSync, readFileSync } from "node:fs";
import { join } from "node:path";

export function only<T>(items: T[], label: string) {
  assert.equal(items.length, 1, `Expected one ${label}, found ${items.length}`);
  return items[0]!;
}

export function artifact(directory: string, name: string) {
  const path = join(directory, name);
  const stat = lstatSync(path, { throwIfNoEntry: false });
  assert(
    stat?.isFile() && stat.size <= 100_000,
    `Expected a regular ${name} up to 100 KB`,
  );
  return readFileSync(path, "utf8");
}
