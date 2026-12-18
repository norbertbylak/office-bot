import { expect, it } from "vitest";
import { align, feedback, segments } from "./lines";

it("keeps replacements aligned after inserted lines without changing line references", () => {
  const groups = segments({
    path: "retry.ts",
    status: "modified",
    added: 3,
    removed: 2,
    blocks: [
      { kind: "context", text: "function retry() {\n" },
      { kind: "deletion", text: "  if (busy)\n    return wait(10);\n" },
      {
        kind: "addition",
        text: "  if (pending)\n    const timeout = 20;\n    return wait(timeout);\n",
      },
      { kind: "context", text: "}" },
    ],
  });
  const pairs = align(groups[1]!);
  expect(pairs.map(({ left, right }) => [left?.number, right?.number])).toEqual(
    [
      [2, 2],
      [undefined, 3],
      [3, 4],
    ],
  );
  expect(groups[2]?.after[0]).toMatchObject({ number: 5, noNewline: true });
});

it("keeps just the filename, original line reference and comment in draft order", () => {
  const path = "src/retry.ts";
  expect(
    feedback(
      [
        { path, side: "after", line: 4, text: "  Use a constant. " },
        { path, side: "before", line: 3, text: "Keep this." },
      ],
      [{ path }],
    ),
  ).toEqual(["retry.ts:4 — Use a constant.", "retry.ts:3 — Keep this."]);
});

it("keeps the path when another reviewed file has the same name even without a note", () => {
  const path = "src/server/index.ts";
  expect(
    feedback(
      [{ path, side: "after", line: 9, text: "Retry here." }],
      [{ path }, { path: "src/client/index.ts" }],
    ),
  ).toEqual(["src/server/index.ts:9 — Retry here."]);
});
