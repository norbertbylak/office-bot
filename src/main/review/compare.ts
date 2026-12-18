import { diffLines } from "diff";
import type { FileChange, TurnReview } from "#shared/chat/review";
import type { Snapshot } from "./snapshot";

const reviewLimit = 2 * 1024 * 1024;

function missed(scan: Snapshot, path: string) {
  if (scan.partial) return true;
  let end = path.length;
  while (end > 0) {
    if (scan.ignored.has(path.slice(0, end))) return true;
    end = path.lastIndexOf("/", end - 1);
  }
  return false;
}

export function compare(before: Snapshot, after: Snapshot): TurnReview {
  const files: FileChange[] = [];
  let partial = before.partial || after.partial;
  let remaining = reviewLimit;
  const deadline = Date.now() + 180;
  const paths = new Set([...before.entries.keys(), ...after.entries.keys()]);
  for (const path of [...paths].sort()) {
    const left = before.entries.get(path);
    const right = after.entries.get(path);
    // A truncated scan is not evidence that a file appeared or disappeared.
    if (
      left === right ||
      (!left && missed(before, path)) ||
      (!right && missed(after, path))
    )
      continue;
    if (
      left?.kind === "text" &&
      right?.kind === "text" &&
      left.text === right.text
    )
      continue;
    if (
      left &&
      right &&
      left.kind !== "text" &&
      right.kind !== "text" &&
      left.kind === right.kind &&
      left.fingerprint === right.fingerprint
    )
      continue;
    if (files.length >= 100) {
      partial = true;
      break;
    }

    const file: FileChange = {
      path,
      status: !left ? "created" : !right ? "deleted" : "modified",
      added: 0,
      removed: 0,
      blocks: [],
    };
    files.push(file);
    if (left && left.kind !== "text") {
      file.unavailable = left.kind;
      continue;
    }
    if (right && right.kind !== "text") {
      file.unavailable = right.kind;
      continue;
    }

    const a = left?.text ?? "";
    const b = right?.text ?? "";
    const size = a.length + b.length;
    const parts =
      size <= remaining && Date.now() <= deadline
        ? diffLines(a, b, { timeout: 20 })
        : undefined;
    if (!parts || parts.reduce((sum, part) => sum + part.count, 0) > 4000) {
      file.unavailable = "large";
      continue;
    }
    remaining -= size;
    for (const { added, removed, count, value } of parts) {
      if (added) file.added += count;
      if (removed) file.removed += count;
      file.blocks.push({
        kind: added ? "addition" : removed ? "deletion" : "context",
        text: value,
      });
    }
  }
  return { files, partial };
}
