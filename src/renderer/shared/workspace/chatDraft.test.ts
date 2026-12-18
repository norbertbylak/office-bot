import { expect, it } from "vitest";
import { appendNotes } from "./chatDraft";

it("adds only missing review comments and allows re-adding a removed multiline note", () => {
  const text = "  My draft  ";
  const first = "price.ts:2 — Check this\nagain.";
  const second = "price.ts:21 — Different.";
  const once = appendNotes(text, [first]);
  expect(appendNotes(once, [first])).toBe(once);
  expect(appendNotes(once, [first, second])).toBe(once + "\n\n" + second);
  expect(appendNotes(text, [first, first])).toBe(once);
  expect(appendNotes(once.replace(first, ""), [first])).toContain(first);
});
