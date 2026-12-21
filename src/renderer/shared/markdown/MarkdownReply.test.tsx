// @vitest-environment happy-dom
import { Tooltip } from "radix-ui";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import "../../i18n";
import { ReplyNavigation, sharedKey } from "./ReplyLink";
import { MarkdownReply } from "./MarkdownReply";

it("keeps literal HTML and whitespace in fenced code alongside formatted prose", () => {
  const html = '<html lang="en">\n  <body>Mira</body>\n</html>';
  const text = [
    "**Example**",
    "",
    "```html",
    html,
    "```",
    "",
    "1. First",
    "2. Second",
  ].join("\n");
  const container = document.createElement("div");
  container.innerHTML = renderToStaticMarkup(<MarkdownReply text={text} />);
  expect(container.querySelector("strong")?.textContent).toBe("Example");
  expect(container.querySelector("pre code")?.textContent).toBe(html + "\n");
  expect(container.querySelector("pre html")).toBeNull();
  expect(container.querySelectorAll("ol > li")).toHaveLength(2);
});

it("keeps web links external and parent paths inert when a CLI links to Shared", () => {
  const container = document.createElement("div");
  const text = [
    "[report](/office/Shared/reports/Release%20notes.md)",
    "[relative](Shared/brief.md)",
    "[outside](Shared/%2e%2e/private.md)",
    "[web](https://example.com/Shared/page)",
    "[local](/office/private.txt)",
    "[remote](//host/Shared/brief.md)",
    "[bad escape](Shared/report%xx.md)",
    "[unavailable](TASK-90)",
    "See TASK-91 and Shared/reports/brief.md.",
    "`TASK-92` and [TASK-93](https://example.com/TASK-93)",
    "[Shared/deceptive.md](Shared/actual.md)",
    "`Shared/TASK-14/Release notes.md`",
    "[`Shared/label.md`](Shared/report.md)",
    "`cat Shared/notes.md`",
    "```",
    "Shared/snippet.md",
    "```",
  ].join("\n");
  container.innerHTML = renderToStaticMarkup(
    <ReplyNavigation.Provider
      value={{
        openFile: () => {},
        findTicket: () => undefined,
        openTicket: () => {},
      }}
    >
      <MarkdownReply text={text} />
    </ReplyNavigation.Provider>,
  );
  expect(
    Array.from(
      container.querySelectorAll("p button"),
      (item) => item.textContent,
    ),
  ).toEqual([
    "Release notes.md",
    "brief.md",
    "TASK-90",
    "TASK-91",
    "brief.md",
    "actual.md",
    "Release notes.md",
    "report.md",
  ]);
  expect(container.querySelectorAll("button:disabled")).toHaveLength(2);
  expect(
    Array.from(container.querySelectorAll("code"), (node) => node.textContent),
  ).toEqual(["TASK-92", "cat Shared/notes.md", "Shared/snippet.md\n"]);
  expect(container.querySelector("a")?.href).toBe(
    "https://example.com/Shared/page",
  );
});

it("keeps formatting without nesting links or controls in a ticket button", () => {
  const container = document.createElement("div");
  container.innerHTML = renderToStaticMarkup(
    <button type="button">
      <MarkdownReply
        inline
        text={
          "**Read** [notes](https://example.com) in `TASK-1`\n\n```js\nrun()\n```"
        }
      />
    </button>,
  );
  expect(container.querySelector("strong")?.textContent).toBe("Read");
  expect(container.textContent).toContain("notes in TASK-1");
  expect(container.textContent).toContain("run()");
  expect(container.querySelector("a, button button, pre, p")).toBeNull();
});

it("resolves screenshot links against the Shared report and never escapes the workspace", () => {
  const report = "TASK-14/iga/report.md";
  expect(sharedKey("./img/after%20Esc.png#details", report)).toBe(
    "TASK-14/iga/img/after Esc.png",
  );
  expect(sharedKey("../tab.png", report)).toBe("TASK-14/tab.png");
  expect(sharedKey("Shared/other.md", report)).toBe("other.md");
  for (const href of [
    "../../../outside.png",
    "%2e%2e/keys",
    "/private/key",
    "//host/shot",
    "file:///secret",
    "a%2fb.png",
    "..%5ckey",
    ".hidden",
  ]) {
    expect(sharedKey(href, report)).toBeUndefined();
  }
  expect(sharedKey("tab.png")).toBeUndefined();
});

it.each([
  ["Symbol: \\* @Adam", "Symbol: * ", ""],
  ["@Adam &amp; \\* @Adam \\* @Adam", "@Adam & * ", " * @Adam"],
])(
  "keeps the selected mention after Markdown decoding in %s",
  (text, before, after) => {
    const start = text.indexOf("@Adam", text.indexOf("\\*"));
    const container = document.createElement("div");
    container.innerHTML = renderToStaticMarkup(
      <Tooltip.Provider>
        <MarkdownReply
          text={text}
          mentions={[{ start, agentId: "dev", name: "Adam" }]}
        />
      </Tooltip.Provider>,
    );
    expect(container.textContent).toBe(before + "@Adam" + after);
    const buttons = container.querySelectorAll("button");
    expect(buttons).toHaveLength(1);
    expect(buttons[0]?.textContent).toBe("@Adam");
    expect(buttons[0]?.previousSibling?.textContent).toBe(before);
  },
);
