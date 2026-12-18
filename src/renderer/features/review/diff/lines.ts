import { diffArrays } from "diff";
import type { FileChange } from "#shared/chat/review";
import { folderName } from "../../../shared/workspace/workspaceLabel";

export interface CodeLine {
  text: string;
  number: number;
  noNewline: boolean;
}

export interface Segment {
  key: string;
  context: boolean;
  before: CodeLine[];
  after: CodeLine[];
}

export function segments(file: FileChange) {
  let oldNumber = 1;
  let newNumber = 1;
  const result: Segment[] = [];
  for (const { kind, text } of file.blocks) {
    const context = kind === "context";
    const previous = result.at(-1);
    const group =
      previous?.context === context
        ? previous
        : {
            context,
            key: oldNumber + "-" + newNumber,
            before: [],
            after: [],
          };
    if (group !== previous) result.push(group);
    const lines = text.split("\n");
    if (lines.at(-1) === "") lines.pop();
    for (const [i, line] of lines.entries()) {
      const code = {
        text: line,
        noNewline: i === lines.length - 1 && !text.endsWith("\n"),
      };
      if (kind !== "addition")
        group.before.push({ ...code, number: oldNumber++ });
      if (kind !== "deletion")
        group.after.push({ ...code, number: newNumber++ });
    }
  }
  return result;
}

interface Pair {
  left: CodeLine | undefined;
  right: CodeLine | undefined;
}

// A few inserted statements shouldn't shift all subsequent replacements.
// Match on the opening expression, then zip the gaps between anchors.
export function align({ before, after }: Segment) {
  const opening = (line: CodeLine) =>
    line.text
      .trim()
      .split(/[=(;{]/, 1)[0]!
      .trim();
  const matches = diffArrays(before.map(opening), after.map(opening), {
    maxEditLength: 100,
  });
  const pairs: Pair[] = [];
  let oldRow = 0;
  let newRow = 0;
  function zip(oldEnd: number, newEnd: number) {
    while (oldRow < oldEnd || newRow < newEnd) {
      pairs.push({
        left: oldRow < oldEnd ? before[oldRow++] : undefined,
        right: newRow < newEnd ? after[newRow++] : undefined,
      });
    }
  }
  let oldEnd = 0;
  let newEnd = 0;
  for (const part of matches ?? []) {
    if (!part.added && !part.removed) zip(oldEnd, newEnd);
    if (!part.added) oldEnd += part.count;
    if (!part.removed) newEnd += part.count;
    if (!part.added && !part.removed) zip(oldEnd, newEnd);
  }
  zip(before.length, after.length);
  return pairs;
}

export interface ReviewNote {
  path: string;
  side: "before" | "after";
  line: number;
  text: string;
}

export function feedback(
  notes: ReviewNote[],
  files: Pick<FileChange, "path">[],
) {
  const names = files.map(({ path }) => folderName(path));
  return notes.map(({ path, line, text }) => {
    const name = folderName(path);
    const unique = names.indexOf(name) === names.lastIndexOf(name);
    return `${unique ? name : path}:${line} — ${text.trim()}`;
  });
}
