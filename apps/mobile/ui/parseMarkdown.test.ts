import { expect, it } from "vitest";
import { parseMarkdown, webLink } from "./parseMarkdown";

it("reparses incomplete code as a reply grows into a GFM table", () => {
  const start = "## Build\n\n```ts\nconst x = 1;";
  expect(parseMarkdown(start)[1]).toMatchObject({
    type: "code",
    value: "const x = 1;",
  });
  expect(
    parseMarkdown(start + "\n```\n\nA | B\n---|---\n1 | 2").map(
      (item) => item.type,
    ),
  ).toEqual(["heading", "code", "table"]);
});

it("blocks non-web schemes, ambiguous authorities and hidden control characters", () => {
  for (const url of [
    "javascript:alert(1)",
    "file:///test",
    "//example.org",
    "https://safe.test@evil.test/",
    "https://example.org/\u202etest",
    "https:\\example.org",
  ]) {
    expect(webLink(url)).toBeUndefined();
  }
  expect(webLink("https://example.org/docs?q=1")).toBe(
    "https://example.org/docs?q=1",
  );
});
