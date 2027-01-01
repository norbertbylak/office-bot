/* global document, window */
import console from "node:console";
import assert from "node:assert/strict";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve, delimiter } from "node:path";
import process from "node:process";
import { DatabaseSync } from "node:sqlite";
import builder from "electron-builder";
import { _electron } from "playwright-core";
import pkg from "../package.json" with { type: "json" };
const { build } = pkg;

const target = process.argv[2] ?? process.arch;
assert.ok(["arm64", "x64"].includes(target), "Expected arm64 or x64");
const desktop = resolve(build.directories.output, "desktop");
await builder.build({
  targets: builder.Platform.MAC.createTarget("dir", builder.Arch[target]),
  publish: "never",
  config: {
    directories: { output: desktop },
    electronFuses: { enableNodeCliInspectArguments: true },
  },
});

const root = mkdtempSync(join(tmpdir(), "office-ui-"));
mkdirSync(".cache/reviews", { recursive: true });
const output = mkdtempSync(".cache/reviews/team-");
const profile = join(root, "profile");
const recurring = "Create a paused backlog review every hour.";
const adjust = "Change the interval to 15 minutes.";
const removeFlow = "Delete the backlog review workflow.";
const changeLanguage = "Switch to Polish.";
const triage =
  "Improve the backlog title and description, assign it to QA and create a Chat quality goal for it.";
const triageReply = "I assigned the test to Ada. It stays in the backlog.";
const remove = "Delete TASK-7.";
const proposal = "Suggest a team.";
const hire = "Great, add those two new agents.";
const question = "Ask Mira for a status update.";
const invoiceFilters = ["1. Day of month", "15. Day of month", ">= 10", "= 10"];
const statusReply = "Mira confirmed that the QA report is ready.";
const discuss =
  "Discuss the title and description with Ada and create a ticket under Chat quality for my review before assignment.";
const criterion = "Tab moves from the title to the description.";
const followUp =
  "@Mira Which channels did you check? Should we change anything?";
const explanation =
  "Stable and Preview both passed. I recommend keeping the current settings.";
const table = [
  "| Name | Job title | Instructions to paste |",
  "| --- | --- | --- |",
  "| Ada | App tester | Check common scenarios and document edge cases. |",
  "| Theo | App developer | Build Office Bot features with React, TypeScript and Electron. |",
].join("\n");
const editPrompt = "Update the release notes.";
const retryPrompt = "Check the latest release notes.";
const streamPrompt = "How should I prepare for a team meeting?";
const fragments = [
  "Start by writing down the goal of the meeting.",
  " Then collect questions from the team and pick the ones that need a group decision.",
  " Finally, assign an owner and a deadline to each action item.",
];
const profiles = [
  { name: "Ada", jobTitle: "QA Engineer", instructions: "Test features." },
  { name: "Theo", jobTitle: "Developer", instructions: "Implement features." },
];

function installCLI() {
  const script = readFileSync("tests/fixtures/subscription-cli.mjs", "utf8");
  const install = (name, body) =>
    writeFileSync(join(root, name), "#!" + process.execPath + "\n" + body, {
      mode: 0o700,
    });
  install("codex", script);
  install("claude", script);
  const completed = {
    tickets: [],
    handoffTo: null,
    askAgentId: null,
    question: null,
    outcome: "done",
  };
  const chat = { memories: [], tickets: [], approvalTitle: null, tool: null };
  writeFileSync(
    join(root, "replies.json"),
    JSON.stringify({
      [recurring]: {
        answer: {
          ...chat,
          reply: "Backlog review is ready. The schedule is paused.",
          workflow: {
            name: "Backlog review",
            schedule: "interval",
            minutes: 60,
            time: "09:00",
            enabled: false,
            runNow: false,
            steps: [
              {
                agentId: "mira",
                project: "",
                prompt: "Review the backlog.",
                approval: false,
              },
            ],
          },
        },
      },
      [adjust]: {
        answer: {
          ...chat,
          reply: "",
          tool: {
            name: "edit_workflow",
            id: 1,
            title: null,
            schedule: null,
            minutes: 15,
            time: null,
            steps: null,
          },
        },
        afterTool: {
          ...chat,
          reply: "Updated the interval. The schedule remains paused.",
        },
      },
      [removeFlow]: {
        answer: {
          ...chat,
          reply: "",
          tool: {
            name: "control_workflow",
            id: 1,
            action: "delete",
            input: null,
            runId: null,
          },
        },
        afterTool: { ...chat, reply: "Backlog review was deleted." },
      },
      [changeLanguage]: {
        answer: {
          ...chat,
          reply: "Apply the new language here.",
          tool: {
            name: "desktop",
            action: "language",
            target: "",
            project: "",
            value: "pl",
          },
        },
      },
      [triage]: {
        fragments: [triageReply, ""],
        answer: {
          ...chat,
          workflow: null,
          reply: triageReply,
          tool: {
            name: "update_tickets",
            changes: [
              {
                key: "TASK-7",
                title: "Test chat recovery",
                description:
                  "Reopen the chat and check that the reply appears once.",
                agentId: "Ada",
                goal: "Chat quality",
                status: null,
              },
            ],
          },
        },
      },
      [remove]: {
        answer: {
          ...chat,
          workflow: null,
          reply: "Remove the duplicate.",
          tool: { name: "delete_tickets", keys: ["TASK-7"] },
        },
      },
      [editPrompt]: {
        networkFailure: true,
        fileChanged: true,
        answer: {
          ...chat,
          workflow: null,
          reply: "Existing changes checked before continuing.",
        },
      },
      [retryPrompt]: {
        networkFailure: true,
        answer: {
          ...chat,
          workflow: null,
          reply: "Release notes checked after reconnecting.",
        },
      },
      [streamPrompt]: {
        summary: "Checked the **project instructions**.",
        reads: ["Agenda.md", "Notes.md"],
        fragments,
        answer: { ...chat, workflow: null, reply: fragments.join("") },
      },
      [followUp]: {
        answer: {
          ...completed,
          reply: explanation,
          outcome: "handoff",
          handoffTo: "me",
        },
      },
      "TASK-8": { reportFolder: true, answer: completed },
      "TASK-9": { reportFolder: true, answer: completed },
      "TASK-10": {
        pauseOnSecond: true,
        resume: {
          ...completed,
          reply: "Resumed with the existing preview check.",
        },
        answer: { ...completed, reply: "Validated both release channels." },
      },
      "TASK-1": {
        answer: {
          reply: "Need an invoice filter",
          tickets: [],
          handoffTo: null,
          askAgentId: null,
          outcome: "blocked",
          question: {
            text: "**Which invoice filter?**",
            suggestions: invoiceFilters,
            requestType: "question",
            humanOnly: true,
          },
        },
        afterReply: {
          ...completed,
          reply: "",
          tool: { name: "use_project", project: "office-bot" },
        },
        afterTool: {
          reply: "Filtered report is ready.",
          tickets: [],
          handoffTo: null,
          askAgentId: null,
          outcome: "done",
          question: null,
        },
      },
      "Plan and start the release tasks": {
        answer: {
          ...chat,
          workflow: null,
          reply:
            "Ada will audit the app while Theo implements streaming. QA starts as soon as the change is ready.",
          tickets: [
            {
              title: "Audit the main chat flows",
              description: "Send the report to Mira.",
              agentId: "Ada",
              goal: null,
              backlog: false,
              after: [],
            },
            {
              title: "Stream chat replies",
              description: "Show partial text.",
              agentId: "Theo",
              goal: null,
              backlog: false,
              after: [],
            },
            {
              title: "Verify streaming",
              description: "Test cancellation and reopening a conversation.",
              agentId: "Ada",
              goal: null,
              backlog: false,
              after: ["step-2"],
            },
          ],
        },
      },
      "TASK-2": { answer: { ...completed, reply: "Saved the report." } },
      "TASK-3": {
        waitFor: "dependency-checked",
        answer: { ...completed, reply: "Streaming ready." },
      },
      "TASK-4": {
        answer: {
          ...completed,
          reply:
            "RC-17 · Reopened the conversation after cancelling. `Shared/reports/Checkout.md`",
        },
      },
      "TASK-6": { hold: true },
      "TASK-5": {
        answer: {
          ...completed,
          outcome: "handoff",
          handoffTo: "Ada",
          reply:
            "Release notes drafted in Shared/release.md. Please check the keyboard shortcuts.",
        },
      },
      "handoff 1 TASK-5": {
        answer: {
          ...completed,
          outcome: "handoff",
          handoffTo: "Theo",
          reply: "The shortcut for closing the preview is missing.",
        },
      },
      "handoff 2 TASK-5": {
        answer: {
          ...completed,
          outcome: "handoff",
          handoffTo: "Ada",
          reply: "Added Escape. Please retest.",
        },
      },
      "handoff 3 TASK-5": {
        answer: {
          ...completed,
          reply: "Verified the shortcuts in RC-18. Ready to publish.",
        },
      },
      "report TASK-3": {
        answer: { reply: "Streaming ready for review.", tickets: [] },
      },
      "report TASK-2": {
        answer: { reply: "Audit complete. No new issues.", tickets: [] },
      },
      "report TASK-4": {
        failFirst: true,
        answer: { reply: "Ready to ship.", tickets: [] },
      },
      "Show report": {
        answer: {
          ...chat,
          reply:
            "Read [the report](/office/Shared/reports/Checkout.md) and open [the review](TASK-1). The old file is Shared/reports/Archived.md.",
        },
      },
      [proposal]: {
        answer: { ...chat, workflow: null, reply: table },
        fragments: [table, ""],
      },
      [hire]: {
        answer: {
          ...chat,
          workflow: null,
          reply: "Ada and Theo are joining the team.",
          tool: { name: "create_agents", agents: profiles },
        },
      },
      [question]: {
        answer: {
          ...chat,
          reply: "I’ll ask.",
          tool: {
            name: "ask_agent",
            scope: "project",
            agentId: "mira",
            question: "What’s the status?",
          },
        },
        afterTool: { ...chat, reply: statusReply },
      },
      [discuss]: {
        answer: {
          ...chat,
          reply: "",
          tool: {
            name: "ask_agent",
            agentId: "Ada",
            scope: "shared",
            question: "How do we check keyboard navigation?",
          },
        },
        afterTool: {
          ...chat,
          reply:
            "I added Ada’s keyboard check. The ticket is ready for your review.",
          tickets: [
            {
              title: "Simplify the ticket title and description",
              description: "Highlight the fields on hover. " + criterion,
              agentId: null,
              goal: "Chat quality",
              backlog: true,
              after: [],
            },
          ],
        },
      },
      "How do we check keyboard navigation?": {
        answer: { reply: criterion },
        waitFor: "consultation-checked",
      },
      "What’s the status?": {
        answer: { reply: "The QA report is ready." },
        waitFor: "visit-checked",
      },
    }),
  );
}

function waitForDialogAnimation(dialog) {
  return dialog.evaluate(async (element) => {
    await Promise.all(
      element.getAnimations().map((animation) => animation.finished),
    );
  });
}

async function verify(page) {
  const button = (name) => page.getByRole("button", { name, exact: true });
  // Only local reviewers use the gallery. CI still captures failures below.
  const capture = async (name, { target = page, settle = 0 } = {}) => {
    if (process.env.GITHUB_ACTIONS === "true") return;
    if (settle) await page.waitForTimeout(settle);
    await target.screenshot({ path: join(output, name + ".png") });
  };
  const send = async (text) => {
    const box = page.getByRole("textbox", { name: "Message your agent…" });
    await box.fill(text);
    await box.press("Enter");
  };
  const measure = () =>
    page.getByRole("table").evaluate((table) => {
      const row = table.rows[0];
      const heights = [row.cells[0], row.cells[1], table.rows[1].cells[0]].map(
        (cell) => {
          const range = document.createRange();
          range.selectNodeContents(cell);
          return range.getClientRects().length;
        },
      );
      const log = table.closest('[role="log"]');
      return {
        width: table.clientWidth,
        lines: heights,
        overflow: log.scrollWidth - log.clientWidth,
      };
    });
  const errors = [];
  page.on("pageerror", (error) => {
    console.error("Renderer error", error.message);
    errors.push(error.message);
  });
  page.setDefaultTimeout(15000);
  const documentLanguage = () => page.locator("html").getAttribute("lang");
  await button("Continue").click();
  const nameInput = page.getByRole("textbox", { name: "Workspace name" });
  await nameInput.waitFor();
  const setupTree = await page.locator("main").ariaSnapshot();
  assert.match(setupTree, /textbox "Workspace name"/);
  assert.match(setupTree, /button "Open office"/);
  const originalName = await nameInput.inputValue();
  const opening = button("Open office");
  const permissions = page
    .locator("summary")
    .filter({ hasText: "Agent access" });
  const access = page.getByRole("combobox", { name: "File access" });
  assert.equal(await access.count(), 0);
  await page.locator("form.welcome-in").evaluate(async (element) => {
    await Promise.all(
      element.getAnimations().map((animation) => animation.finished),
    );
  });
  await capture("setup");
  await nameInput.fill("  ");
  assert(await opening.isDisabled());
  await nameInput.fill(originalName);
  await permissions.press("Enter");
  await capture("setup-options");
  await access.click();
  await page.getByRole("option", { name: "Workspace", exact: true }).click();
  await access.getByText("Workspace", { exact: true }).waitFor();
  // Interrupting setup must not open the composer or discard saved restrictions.
  await page.reload();
  await button("Continue").press("Enter");
  await permissions.click();
  await access.getByText("Workspace", { exact: true }).waitFor();
  assert.equal(
    await page.getByRole("textbox", { name: "Message your agent…" }).count(),
    0,
  );
  await access.click();
  await page.getByRole("option", { name: "Full access", exact: true }).click();
  await access.getByText("Full access", { exact: true }).waitFor();
  await button("Open office").press("Enter");
  assert.equal(await documentLanguage(), "en");
  await page.getByRole("textbox", { name: "Message your agent…" }).waitFor();
  const modelButton = page.getByRole("button", { name: /^Choose model/ });
  const composer = page.getByRole("textbox", { name: "Message your agent…" });
  await modelButton.getByText("GPT · Standard").waitFor();
  await capture("chat-empty");
  await composer.fill("Preserve my draft");
  await modelButton.press("Enter");
  await page.getByRole("combobox", { name: "Effort" }).selectOption("high");
  await capture("codex-picker");
  const searchModels = page.getByRole("textbox", { name: "Search models" });
  await searchModels.fill("no-such-model");
  await page.getByText("No matching models").waitFor();
  await searchModels.fill("compact");
  await button("GPT · Compact").press("Enter");
  await modelButton.getByText("GPT · Compact").waitFor();
  assert.equal(await composer.inputValue(), "Preserve my draft");
  await composer.clear();
  await modelButton.press("Enter");
  await button("Claude").click();
  await page.getByText(/Claude Code CLI 1\.0\.0/).waitFor();
  await capture("model-picker");
  await page.keyboard.press("Escape");
  await button("Claude usage").hover();
  await page.getByRole("tooltip").filter({ hasText: "83% left" }).waitFor();
  await capture("provider-usage");
  await page.mouse.move(400, 200);
  await page.keyboard.press("Escape");
  const stop = button("Stop");
  const log = page.getByRole("log");
  const replies = log.locator(".chat-markdown:not(details *)");
  const replyPreview = log
    .getByRole("status")
    .filter({ hasText: "Reply preview" });
  const first = fragments[0];
  const full = fragments.join("");
  await send(streamPrompt);
  await page.getByText(first, { exact: true }).waitFor();
  assert(await stop.isVisible());
  const activity = page.getByRole("log").locator("article").first();
  const progress = activity
    .locator("strong")
    .filter({ hasText: "project instructions" });
  await replyPreview.waitFor();
  await progress.waitFor();
  assert.equal(await activity.getByText("private fixture data").count(), 0);
  await capture("live", { target: activity });
  await capture("chat-first-fragment");
  writeFileSync(join(root, "next-fragment"), "");
  await page.getByText(first + fragments[1], { exact: true }).waitFor();
  assert(await stop.isVisible());
  assert.equal(await replies.count(), 1);
  await capture("chat-next-fragment");
  writeFileSync(join(root, "next-fragment"), "");
  await stop.waitFor({ state: "hidden" });
  await page.getByText(full, { exact: true }).waitFor();
  assert.equal(await replyPreview.count(), 0);
  assert.equal(await progress.isVisible(), false);
  await capture("complete", { target: activity });
  await page.reload();
  await page.getByText(full, { exact: true }).waitFor();
  assert.deepEqual(await replies.allTextContents(), [full]);
  await page.locator(".dawn").waitFor({ state: "hidden" });
  assert.equal(await progress.isVisible(), false);
  await capture("chat-reopened");
  const history = activity.locator("summary").filter({ hasText: "Worked for" });
  await history.press("Enter");
  await progress.waitFor();
  const reads = activity.locator("summary").filter({ hasText: "Read files" });
  await reads.press("Space");
  await activity.getByText("Notes.md", { exact: true }).waitFor();
  await capture("expanded", { target: activity });
  await capture("chat-activity");
  await history.click();
  assert.equal(await progress.isVisible(), false);

  await send(streamPrompt);
  await page.getByText(first, { exact: true }).waitFor();
  await stop.press("Enter");
  await page.getByText("Stopped.", { exact: true }).waitFor();
  assert.equal(await replyPreview.count(), 0);
  await page.reload();
  await page.getByText("Stopped.", { exact: true }).waitFor();
  assert.deepEqual(await replies.allTextContents(), [full, first]);
  await page.locator(".dawn").waitFor({ state: "hidden" });
  await capture("chat-stopped");
  const db = new DatabaseSync(join(profile, "workspace.sqlite"), {
    readOnly: true,
  });
  try {
    assert.deepEqual(
      db
        .prepare("SELECT status,reply FROM turns WHERE text=? ORDER BY rowid")
        .all(streamPrompt)
        .map(({ status, reply }) => [status, reply]),
      [
        ["complete", full],
        ["stopped", first],
      ],
    );
  } finally {
    db.close();
  }
  // Sending from history must reveal the new turn. Later deltas must leave
  // the user free to read older messages.
  await send(
    Array.from({ length: 60 }, (_, i) => "Agenda item " + (i + 1)).join("\n"),
  );
  await log.getByText("Session reply", { exact: true }).waitFor();
  const scrollUp = async () => {
    await log.hover();
    await page.mouse.wheel(0, -900);
    await page.waitForFunction(
      () => document.querySelector('[role="log"]').scrollTop < -300,
    );
  };
  await scrollUp();
  await composer.fill(streamPrompt);
  await button("Send message").click();
  await replyPreview.waitFor();
  assert.equal(await log.evaluate((element) => element.scrollTop), 0);
  await capture("chat-sent");
  await scrollUp();
  writeFileSync(join(root, "next-fragment"), "");
  await log.getByText(first + fragments[1], { exact: true }).waitFor();
  assert(await log.evaluate((element) => element.scrollTop < -300));
  await stop.click();
  await stop.waitFor({ state: "hidden" });
  await button("New conversation").click();
  await replies.first().waitFor({ state: "detached" });
  await send(proposal);
  await button("Stop").waitFor();
  await capture("01-working");
  await page.getByRole("table").waitFor();
  const narrow = await measure();
  await capture("02-narrow");
  const splitter = page.getByRole("separator", {
    name: "Resize office and action center",
  });
  await splitter.focus();
  await page.keyboard.press("Home");
  await page.waitForFunction(
    (width) => document.querySelector("table").clientWidth > width + 120,
    narrow.width,
  );
  // Keep the proposal streaming until the canvas has caught up with the chat.
  // Otherwise the temporary Finished badge can expire during a slow resize.
  await page.waitForFunction(() => {
    const surface = document.querySelector('[role="application"]');
    const canvas = surface.getBoundingClientRect();
    const drawing = surface.querySelector("canvas").getBoundingClientRect();
    return Math.abs(drawing.width - canvas.width) <= 1;
  });
  writeFileSync(join(root, "next-fragment"), "");
  // The desk used to disappear off the right edge after resizing the chat.
  await page.waitForFunction(() => {
    const canvas = document
      .querySelector('[role="application"]')
      .getBoundingClientRect();
    const label = document
      .querySelector('[aria-label="Mira · Finished"]')
      ?.getBoundingClientRect();
    return (
      label &&
      label.width > 0 &&
      Math.abs(label.left + label.width / 2 - canvas.left - canvas.width / 2) <
        canvas.width * 0.2
    );
  });
  const wide = await measure();
  await capture("03-wide");
  for (const size of [narrow, wide]) {
    assert.deepEqual(size.lines, [1, 1, 1], "A short word split across lines");
    assert.equal(size.overflow, 0, "The transcript overflows");
  }
  await splitter.focus();
  await page.keyboard.press("End");
  // Reload immediately after moving the splitter to catch a delayed layout save.
  await page.reload();
  await splitter.waitFor();
  assert.equal(await splitter.getAttribute("aria-valuenow"), "70");
  await send(hire);
  await button("Chat with Ada").waitFor();
  await capture("04-added", { settle: 600 });
  await button("Chat with Theo").click();
  await page.getByText("Chat with Theo", { exact: true }).waitFor();
  await send(question);
  await page.getByText("Asking Mira", { exact: true }).waitFor();
  await button("Theo · Asking Mira").waitFor();
  await capture("05-visit", { settle: 2300 });
  writeFileSync(join(root, "visit-checked"), "");
  await page.getByText(statusReply, { exact: true }).waitFor();
  await capture("06-answer");
  await page.reload();
  await page.getByRole("tab", { name: "Team" }).click();
  const tiles = page.getByRole("list", { name: "Team", exact: true });
  await tiles.getByRole("button", { name: "Theo" }).waitFor();
  assert.deepEqual(await tiles.getByRole("button").allInnerTexts(), [
    "Add new",
    "Mira",
    "Ada",
    "Theo",
  ]);
  await page.locator(".dawn").waitFor({ state: "hidden" });
  await capture("07-restart");
  await tiles.getByRole("button", { name: "Mira" }).click();
  await page.getByRole("tab", { name: "Chat", exact: true }).click();
  await button("Chat with Theo").waitFor();
  await send(hire);
  await page.getByText(/No agents were added/).waitFor();
  assert.equal(await button("Chat with Theo").count(), 1);
  await capture("08-duplicate");
  await button("Chat with Theo").click();
  const workingFolder = (name) => button("Working folder · " + name);

  await composer.fill("Keep this draft");
  await workingFolder("Agent folder").click();
  await capture("09-picker");
  const add = page.getByRole("button", { name: /^Add project folder/ });
  await add.click();
  await workingFolder("office-bot").waitFor();
  assert.equal(await composer.inputValue(), "Keep this draft");
  await page.getByText(statusReply, { exact: true }).waitFor();
  await capture("09-same-conversation");
  await workingFolder("office-bot").click();
  const projectSearch = page.getByRole("textbox", { name: "Search projects" });
  await projectSearch.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  assert(await add.evaluate((element) => element === document.activeElement));
  await capture("09-add-folder");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await page.getByRole("menuitem", { name: "Only Theo" }).click();
  await button("Add project folder… Only Theo").waitFor();
  await add.click();
  await workingFolder("finance").waitFor();
  await button("New conversation").click();
  await button("finance").waitFor();
  await send(question);
  await button("Deny").waitFor();
  await capture("10-request");
  await page.getByRole("tab", { name: "Team" }).click();
  await button("Mira needs access").click();
  await button("Deny").click();
  await page.getByText("Access denied. No files were shared.").waitFor();
  await send(question);
  await button("Allow once").press("Enter");
  await page.getByText(statusReply, { exact: true }).waitFor();
  await send(question);
  await button("Always allow").click();
  await page.getByText(statusReply, { exact: true }).nth(1).waitFor();
  await button("Settings").click();
  await button("Projects").click();
  const choice = (name) => page.getByRole("combobox", { name, exact: true });
  await choice("Mira").getByText("Read only", { exact: true }).waitFor();
  await capture("11-projects");
  await choice("File access").click();
  await page.getByRole("option", { name: "Workspace", exact: true }).click();
  await choice("File access").getByText("Workspace", { exact: true }).waitFor();
  await choice("Ada").click();
  await page.getByRole("option", { name: "Read only", exact: true }).click();
  await choice("Ada").getByText("Read only", { exact: true }).waitFor();
  await page.keyboard.press("Escape");
  await button("Agent settings").click();
  await page.getByRole("tab", { name: "Access" }).click();
  await capture("12-access");
  await choice("File access").getByText("Workspace · Team").waitFor();
  await choice("File access").click();
  await page.getByRole("option", { name: "Full access", exact: true }).click();
  await choice("File access")
    .getByText("Full access", { exact: true })
    .waitFor();
  await choice("Approvals").click();
  await page
    .getByRole("option", { name: "Ask when needed", exact: true })
    .click();
  await choice("Approvals").getByText("Ask when needed").waitFor();
  assert.equal(await choice("Computer Use").count(), 0);
  await capture("12-limited");
  await page
    .getByRole("tabpanel", { name: "Access" })
    .getByRole("button", { name: "Close" })
    .click();
  await send("Approval test");
  await button("Allow once").waitFor();
  assert.equal(await button("Always allow").count(), 0);
  await capture("12-command");
  await button("Deny").press("Enter");
  await page.getByText("Operation declined", { exact: true }).waitFor();
  await send("Approval test");
  await button("Allow once").click();
  await page.getByText("Allowed once", { exact: true }).waitFor();
  // A command approval cannot authorize a later connector request.
  await send("Connector test");
  await button("Allow once").waitFor();
  assert.equal(await button("Always allow").count(), 0);
  await button("Deny").press("Enter");
  await page.getByText("Operation declined", { exact: true }).nth(1).waitFor();
  await button("Tickets").click();
  await button("New ticket").click();
  await choice("Assignee").click();
  await page.getByRole("option", { name: /Ada/ }).click();
  assert.equal(await choice("Project").count(), 0);
  const field = (name) => page.getByRole("textbox", { name, exact: true });
  await field("Title").fill("Release");
  await field("Description").fill("Check the invoice");
  await capture("13-ticket");
  await page.mouse.click(5, 5);
  await button("New ticket").click();
  assert.equal(await field("Title").inputValue(), "Release");
  assert.equal(await field("Description").inputValue(), "Check the invoice");
  assert.equal(await choice("Project").count(), 0);
  await button("Discard draft").click();
  await button("New ticket").click();
  assert.equal(await field("Title").inputValue(), "");
  await page.keyboard.press("Escape");
  await button("Workflow").click();
  await button("New workflow").click();
  await choice("Project").click();
  await page.getByRole("option", { name: /finance/ }).click();
  await choice("Project").getByText("finance").waitFor();
  await field("Workflow name").fill("Morning");
  await field("Step 1").fill("Check");
  await button("Add step").click();
  await field("Step 2").fill("Report");
  await capture("14-workflow");
  await page.keyboard.press("Escape");
  await button("New workflow").click();
  assert.equal(await field("Step 1").inputValue(), "Check");
  assert.equal(await field("Step 2").inputValue(), "Report");
  await button("Discard draft").click();
  await button("Tickets").click();
  await button("New ticket").click();
  await field("Title").fill("Verify checkout report");
  await choice("Status").click();
  await page.getByRole("option", { name: "Backlog", exact: true }).click();
  await button("Create ticket").click();
  await button("Files").press("Enter");
  const empty = page.getByText("Your team’s shared folder");
  await empty.waitFor();
  await capture("15-empty");
  await button("Add files").click();
  const brief = page.getByRole("button", { name: /Brief.md/ });
  await brief.waitFor();
  const shared = join(profile, "Shared");
  const source = join(root, "Brief.md");
  assert.equal(
    readFileSync(join(shared, "Brief.md"), "utf8"),
    readFileSync(source, "utf8"),
  );
  writeFileSync(source, "Duplicate");
  await button("Add files").press("Enter");
  await page.getByText(/No files were replaced/).waitFor();
  assert.notEqual(readFileSync(join(shared, "Brief.md"), "utf8"), "Duplicate");
  const reports = join(shared, "reports");
  mkdirSync(reports);
  writeFileSync(
    join(reports, "Checkout.md"),
    [
      "# Checkout review",
      "",
      "All three scenarios passed. The order total is **91 PLN**.",
      "",
      "## Checks",
      "",
      "| Scenario | Result |",
      "| --- | --- |",
      "| 7 × 13 PLN | 91 PLN |",
      "| Empty basket | Checkout disabled |",
      "| Duplicate payment | Blocked |",
      "",
      "## Next step",
      "",
      "Ask QA to verify the receipt on mobile.",
    ].join("\n"),
  );
  writeFileSync(join(reports, "Orders.csv"), "Order,Total\nA-153,91");
  writeFileSync(join(shared, "Settings.json"), '{"currency":"PLN"}');
  await button("Refresh files").click();
  const checkout = page.getByRole("button", {
    name: /^Checkout\.md Shared\/reports/,
  });
  await checkout.waitFor();
  await capture("16-list");
  const search = page.getByRole("textbox", {
    name: "Search files and folders",
  });
  await search.fill("missing");
  await page.getByText("No matching files").waitFor();
  await search.fill("reports/");
  assert.equal(await brief.count(), 0);
  await button("Clear search").click();
  rmSync(join(shared, "Brief.md"));
  await brief.click();
  await page.getByText(/Couldn’t read this file/).waitFor();
  await button("Refresh files").click();
  await brief.waitFor({ state: "detached" });
  await checkout.press("Enter");
  await page.getByRole("heading", { name: "Checkout review" }).waitFor();
  await button("Close preview").click();
  writeFileSync(
    join(shared, "Logo.PNG"),
    readFileSync("src/renderer/public/icon.png"),
  );
  const archived = join(reports, "Archived.md");
  writeFileSync(archived, "Previous checkout report");
  await send("Show report");
  const logo = page.getByRole("button", { name: /Logo.PNG/ });
  await logo.click();
  await page.waitForFunction(
    () =>
      document.querySelector("article img[src^='data:image/png']")
        ?.naturalWidth > 0,
  );
  await button("Workflow").click();
  const reply = page.getByRole("log");
  const replyCard = (name) => reply.getByRole("button", { name, exact: true });
  await replyCard("Checkout.md").waitFor();
  await capture("17-chat-cards");
  await replyCard("TASK-1").press("Enter");
  const linkedTicket = page.getByRole("dialog", { name: "TASK-1" });
  await linkedTicket
    .getByRole("button", { name: "Verify checkout report" })
    .waitFor();
  await capture("17-linked-ticket");
  await page.keyboard.press("Escape");
  rmSync(archived);
  await replyCard("Archived.md").click();
  await page.getByText(/Couldn’t read this file/).waitFor();
  await capture("17-missing-file");
  await replyCard("Checkout.md").click();
  await page
    .getByRole("heading", { name: "Shared/reports/Checkout.md", exact: true })
    .waitFor();
  await page.getByRole("heading", { name: "Checkout review" }).waitFor();
  await capture("17-preview", { settle: 300 });
  await splitter.press("Home");
  await search.waitFor({ state: "hidden" });
  await capture("18-compact");
  await button("File actions").click();
  await page.getByRole("menuitem", { name: "Copy path" }).waitFor();
  await page.keyboard.press("Escape");
  await button("Expand preview").press("Enter");
  await page
    .getByRole("dialog")
    .getByRole("heading", { name: "Checkout review" })
    .waitFor();
  await waitForDialogAnimation(page.getByRole("dialog"));
  await capture("18-expanded");
  await page.keyboard.press("Escape");
  const message = page.getByRole("textbox", { name: "Message your agent…" });
  await button("Close preview").click();
  const longName = "brief-2026-12-13-order-processing-and-shipping-team.md";
  writeFileSync(
    join(shared, longName),
    "# Release checklist\n\n" + "Review the order. ".repeat(120),
  );
  await button("Refresh files").click();
  await page.getByRole("button", { name: /brief-2026/ }).click();
  const originalSize = await app.evaluate(({ BrowserWindow }) => {
    const window = BrowserWindow.getAllWindows()[0];
    const size = window.getSize();
    window.setSize(800, 600);
    return size;
  });
  await splitter.press("Home");
  await page.getByRole("heading", { name: "Release checklist" }).waitFor();
  await page.waitForFunction(() => window.innerWidth === 800);
  const preview = page.locator("article").filter({ hasText: longName });
  const visible = await preview.evaluate((element) => {
    const header = element.querySelector("header").getBoundingClientRect();
    const footer = element.querySelector("footer").getBoundingClientRect();
    return (
      header.top >= 0 &&
      footer.bottom <= window.innerHeight &&
      footer.top - header.bottom > 200
    );
  });
  assert(
    visible,
    "The title squeezed out the preview or pushed its action off screen",
  );
  await capture("18-minimum");
  await button("Close preview").click();
  await app.evaluate(
    ({ BrowserWindow }, size) =>
      BrowserWindow.getAllWindows()[0].setSize(...size),
    originalSize,
  );
  await checkout.click();
  await message.fill("Please verify");
  const addReference = page.getByRole("button", { name: /^Add to chat/ });
  await addReference.click();
  await addReference.press("Enter");
  const chip = button("Remove Shared/reports/Checkout.md from draft");
  await chip.waitFor();
  assert.equal(await chip.count(), 1);
  assert.equal(await message.inputValue(), "Please verify");
  await splitter.press("End");
  await capture("19-draft");
  await button("Close preview").click();
  await search.waitFor();
  await page.getByRole("button", { name: /Switch workspace/ }).click();
  await button("New workspace").click();
  await page.getByRole("textbox", { name: "Name", exact: true }).fill("Studio");
  await button("Create workspace").click();
  await button("Switch workspace · Studio").waitFor();
  await button("Files").click();
  await empty.waitFor();
  assert.equal(await checkout.count(), 0);
  await page.locator(".dawn").waitFor({ state: "hidden" });
  await capture("20-isolation");
  // The earlier file belongs to another workspace. The report link must open this copy.
  const spaces = join(profile, "workspaces");
  const studio = join(spaces, readdirSync(spaces)[0], "Shared", "reports");
  mkdirSync(studio, { recursive: true });
  copyFileSync(
    resolve("src/renderer/public/icon.png"),
    join(studio, "after Esc.png"),
  );
  writeFileSync(
    join(studio, "Checkout.md"),
    "# RC-17 report\n\nCancellation and reopening passed in Studio.\n\n[After Esc](after%20Esc.png) · [Unavailable](missing.png)",
  );
  assert.equal(await message.inputValue(), "");
  assert.equal(await chip.count(), 0);
  await message.fill("Private draft");
  await button("New conversation").click();
  await page.waitForFunction(
    () => document.querySelector("textarea")?.value === "",
  );
  await page.getByRole("tab", { name: "Team" }).click();
  await page.getByRole("button", { name: /Draft · Private draft/ }).click();
  assert.equal(await message.inputValue(), "Private draft");
  await page.getByRole("tab", { name: "Team" }).click();
  await button("Add new").click();
  // Browsing another specialist must preserve both custom and edited instructions.
  const specialist = (name) => page.getByRole("radio", { name, exact: true });
  const instructions = field("Instructions (optional)");
  assert(await specialist("Product Designer").isChecked());
  assert.equal(await instructions.count(), 0);
  // Dismissing a setup guide must not close the hiring dialog or hire anyone.
  await button("Figma").press("Enter");
  const guide = page.getByRole("dialog", { name: "Figma", exact: true });
  await guide.getByRole("button", { name: "Codex", exact: true }).waitFor();
  await page.keyboard.press("Escape");
  await guide.waitFor({ state: "hidden" });
  assert(await specialist("Product Designer").isChecked());
  await specialist("Custom agent").click();
  await field("Agent name").fill("  mIRA ");
  assert.equal(await button("Add agent").isDisabled(), true);
  await field("Agent name").fill("Jan");
  assert.equal(await button("Add agent").isEnabled(), true);
  await instructions.fill("Review the release notes.");
  await specialist("Product Designer").click();
  await button("Customize profile").click();
  assert.equal(await field("Job title").inputValue(), "Product Designer");
  await instructions.fill("Keep the original palette.");
  await specialist("Product Designer").press("ArrowDown");
  assert(await specialist("Feedback Analyst").isChecked());
  await specialist("Product Designer").click();
  await button("Customize profile").click();
  assert.equal(await instructions.inputValue(), "Keep the original palette.");
  await specialist("Custom agent").click();
  assert.equal(await field("Agent name").inputValue(), "Jan");
  assert.equal(await instructions.inputValue(), "Review the release notes.");
  await page.keyboard.press("Escape");
  await page.getByRole("tab", { name: "Chat", exact: true }).click();
  await button("Tickets").click();
  await button("New ticket").click();
  await field("Title").fill("Invoice");
  await field("Description").fill("Prepare a report in office-bot.");
  await page
    .getByRole("dialog")
    .getByRole("combobox", { name: "Assignee" })
    .click();
  await page.getByRole("option", { name: /Mira/ }).click();
  await choice("Status").click();
  await page.getByRole("option", { name: "To do", exact: true }).click();
  await button("Queue ticket").click();
  const questionRow = page.getByRole("button", {
    name: /TASK-1.*Which invoice filter/,
  });
  await questionRow
    .locator("strong")
    .filter({ hasText: "Which invoice filter?" })
    .waitFor();
  await questionRow.click();
  await page
    .getByRole("dialog")
    .locator("strong")
    .filter({ hasText: "Which invoice filter?" })
    .waitFor();
  assert(await button("Send answer").isDisabled());
  await field("Your answer").fill("@Mir");
  await page.getByRole("option", { name: /Mira/ }).waitFor();
  await field("Your answer").press("Enter");
  assert.equal(await field("Your answer").inputValue(), "@Mira ");
  await field("Your answer").clear();
  // Markdown used to strip list numbers and the leading comparison operator.
  const suggestions = page.getByRole("group", { name: "Suggested answers" });
  for (const name of invoiceFilters) {
    const option = suggestions.getByRole("button", { name, exact: true });
    assert.equal(await option.innerText(), name);
  }
  const date = button("15. Day of month");
  await date.press("Space");
  assert.equal(await date.getAttribute("aria-pressed"), "true");
  await date.press("Space");
  assert(await button("Send answer").isDisabled());
  await button(">= 10").click();
  await field("Your answer").fill("Include delivery");
  await page.keyboard.press("Escape");
  await questionRow.click();
  assert.equal(await button(">= 10").getAttribute("aria-pressed"), "true");
  assert.equal(await field("Your answer").inputValue(), "Include delivery");
  await capture("21-restored-answer");
  const ticket = (id) =>
    page.evaluate(
      async (id) =>
        (await window.officeBot.workBoard()).tickets.find((t) => t.id === id),
      id,
    );
  const waiting = await ticket(1);
  await button("Open conversation · Mira").click();
  await page.getByText("Need an invoice filter", { exact: true }).waitFor();
  await workingFolder("Agent folder").click();
  await add.click();
  await workingFolder("office-bot").waitFor();
  await page.getByText("Need an invoice filter", { exact: true }).waitFor();
  await capture("21-connected");
  await workingFolder("office-bot").click();
  await button("Agent folder").click();
  await workingFolder("Agent folder").waitFor();
  await button("Tickets, 1 needs your attention").click();
  await questionRow.click();
  assert.equal(await field("Your answer").inputValue(), "Include delivery");
  await field("Your answer").press("Meta+Enter");
  await button("View result").waitFor();
  await field("Find by ID, title or description").fill("missing");
  await page.getByText("No matching tickets").waitFor();
  assert.equal(await button("View result").count(), 0);
  await field("Find by ID, title or description").clear();
  await button("View result").click();
  await page.getByText("Filtered report is ready.", { exact: true }).waitFor();
  const resumed = await ticket(1);
  assert.equal(resumed.questions[0].reply.choice, ">= 10");
  assert.equal(resumed.chat.thread, waiting.chat.thread);
  assert(resumed.chat.project.endsWith("/office-bot"));
  await page.getByText("Need an invoice filter", { exact: true }).waitFor();
  const transcript = page.getByRole("log");
  assert.equal(
    await transcript.getByRole("button", { name: /TASK-1.*Invoice/ }).count(),
    1,
  );
  const transcriptText = await transcript.innerText();
  assert.doesNotMatch(
    transcriptText,
    /TASK-1 · Invoice|Prepare a report in office-bot/,
  );
  assert.match(transcriptText, />= 10\s+Include delivery/);
  await capture("22-result");
  await transcript.getByRole("button", { name: /TASK-1.*Invoice/ }).click();
  const answered = page.getByRole("dialog");
  await answered.getByText(">= 10", { exact: true }).waitFor();
  await answered.getByText("Include delivery", { exact: true }).waitFor();
  assert.equal(
    await answered.getByText("Which invoice filter?", { exact: true }).count(),
    1,
  );
  await field("Add comment").waitFor();
  await capture("22-discussion");
  await page.keyboard.press("Escape");
  await workingFolder("office-bot").waitFor();
  await button("Agent settings").click();
  await page.getByRole("tab", { name: "Memory" }).click();
  await page.getByText(/Tell your agent what to remember/).waitFor();
  await page.keyboard.press("Escape");
  await button("New conversation").click();
  await page.getByText("Chat with Mira", { exact: true }).waitFor();
  await button("Agent folder").waitFor();
  await send(hire);
  await button("Chat with Theo").waitFor();
  await send("Plan and start the release tasks");
  await page
    .getByRole("log")
    .getByText(/Waiting for TASK-3/)
    .waitFor();
  await capture("23-plan");
  await page.getByRole("button", { name: /Verify streaming.*TASK-4/ }).click();
  await button("Remove TASK-3").waitFor();
  await choice("Status").getByText("Waiting", { exact: true }).waitFor();
  await capture("24-links");
  await page.keyboard.press("Escape");
  writeFileSync(join(root, "dependency-checked"), "");
  // A delivery failure must be distinguishable from a failed implementation.
  const plan = page.getByRole("log");
  await plan
    .getByRole("button", { name: "Retry report" })
    .waitFor({ timeout: 40000 });
  const original = await ticket(4);
  assert.equal(original.status, "done");
  assert.equal(original.report.state, "failed");
  await plan.getByRole("button", { name: /Verify streaming.*TASK-4/ }).click();
  const delivery = page.getByRole("dialog");
  await delivery.getByText("Report not delivered").waitFor();
  await delivery
    .locator(".chat-markdown")
    .getByText(/RC-17 · Reopened/)
    .waitFor();
  await delivery.getByRole("button", { name: "Checkout.md" }).waitFor();
  await delivery
    .getByText("Retrying sends the result only.", { exact: false })
    .last()
    .scrollIntoViewIfNeeded();
  await delivery.getByText("Report not delivered").hover();
  await page.mouse.wheel(0, 480);
  await capture("25-delivery-failed");
  await delivery.getByRole("button", { name: "Retry report" }).press("Enter");
  await delivery.getByText("Report received").click();
  const receipt = delivery
    .locator(".chat-markdown")
    .getByText("Ready to ship.", { exact: true });
  await receipt.waitFor();
  const delivered = await ticket(4);
  assert.equal(delivered.resultTurn, original.resultTurn);
  assert.equal(delivered.report.state, "sent");
  assert.deepEqual(delivered.activity, original.activity);
  assert.equal(
    await delivery.getByRole("button", { name: "Checkout.md" }).count(),
    1,
  );
  await receipt.scrollIntoViewIfNeeded();
  await delivery.getByText("Report received").hover();
  await page.mouse.wheel(0, 480);
  await capture("25-reported");
  const clarificationText = "Use keyboard navigation in future checks.";
  await field("Add comment").fill(clarificationText);
  await field("Add comment").press("Meta+Enter");
  await delivery.getByText(clarificationText, { exact: true }).waitFor();
  await page.keyboard.press("Escape");
  await page.getByText("3 / 3", { exact: true }).waitFor();
  await button("Tickets").click();
  // A plan alone should never create a goal. Commit the new name only with the ticket.
  assert.equal(await choice("Goal").count(), 0);
  await page.getByRole("button", { name: /^Done \d/ }).click();
  const resultRow = page
    .locator("details")
    .getByRole("button", { name: /TASK-4.*Verify streaming/ });
  await resultRow.click();
  const goalDialog = page.getByRole("dialog");
  const editorGoal = goalDialog.getByRole("combobox", {
    name: "Goal",
    exact: true,
  });
  const goalInput = field("Goal name");
  await editorGoal.click();
  await page.getByRole("option", { name: "New goal" }).press("Enter");
  await goalInput.waitFor();
  assert(await goalInput.evaluate((input) => input === document.activeElement));
  await goalInput.fill("   ");
  assert(await button("Save").isDisabled());
  await goalInput.press("Escape");
  await editorGoal.getByText("No goal").waitFor();
  await editorGoal.click();
  await page.getByRole("option", { name: "New goal" }).click();
  await goalInput.fill("Public beta");
  assert.match(await goalDialog.ariaSnapshot(), /textbox "Goal name"/);
  await waitForDialogAnimation(goalDialog);
  await capture("goal-create");
  await button("Save").click();
  await button("Filter by goal · Public beta").click();
  await choice("Goal").getByText("Public beta").waitFor();
  await capture("goal");
  await resultRow.click();
  await goalDialog.getByText(clarificationText, { exact: true }).waitFor();
  await editorGoal.getByText("Public beta").waitFor();
  await button("Plan conversation").press("Enter");
  await page.getByRole("log").getByText("3 / 3", { exact: true }).waitFor();
  await page.getByRole("tab", { name: "Team" }).click();
  const related = page
    .locator("summary")
    .filter({ hasText: "Ticket conversations" })
    .first();
  await related.press("Enter");
  await capture("grouped-history");
  await button("Tickets").click();
  await button("New ticket").click();
  await field("Title").fill("Publish release notes");
  await editorGoal.click();
  await page.getByRole("option", { name: "Public beta" }).click();
  await choice("Assignee").click();
  await page.getByRole("option", { name: /Theo/ }).click();
  const description = field("Description");
  await choice("Assignee").getByText("Theo", { exact: true }).waitFor();
  await description.click();
  await description.pressSequentially("@Nobody");
  await page.getByText("No matching teammates").waitFor();
  await description.press("Escape");
  await description.fill("@theo");
  await page.getByRole("option", { name: /Theo/, selected: true }).waitFor();
  await description.press("Tab");
  assert(
    await description.evaluate((element) => element === document.activeElement),
  );
  assert.equal(await description.inputValue(), "@Theo ");
  await description.pressSequentially(
    "draft the release notes, then pass to @Ad",
  );
  await page.getByRole("option", { name: /Ada/ }).click();
  assert.match(await description.inputValue(), /@Ada /);
  await description.pressSequentially("for verification.");
  await choice("Status").getByText("Backlog", { exact: true }).waitFor();
  await page.getByText("Depends on", { exact: true }).click();
  await button("Link ticket").click();
  const searchLinks = page
    .getByPlaceholder("Find by ID, title or description")
    .last();
  await searchLinks.fill("missing");
  await page.getByText("No matching tickets in this project").waitFor();
  await searchLinks.fill("TASK-4");
  await page
    .getByRole("button", { name: /TASK-4.*Verify streaming/ })
    .press("Enter");
  await capture("26-picker");
  await page.keyboard.press("Escape");
  // Opening a dependency must not submit or reset the new ticket.
  const dependency = goalDialog.getByRole("button", {
    name: /TASK-4.*Verify streaming/,
  });
  const releaseDraft = await description.inputValue();
  await dependency.press("Enter");
  await page.getByRole("dialog", { name: "TASK-4", exact: true }).waitFor();
  await page.keyboard.press("Escape");
  assert.equal(await field("Title").inputValue(), "Publish release notes");
  assert.equal(await description.inputValue(), releaseDraft);
  await button("Remove TASK-4").waitFor();
  await button("Create ticket").click();
  await choice("Goal").getByText("All goals").waitFor();
  assert((await ticket(4)).goalId);
  assert.equal((await ticket(5)).goalId, (await ticket(4)).goalId);
  await capture("goal-reused");
  await page
    .getByRole("button", { name: /TASK-5.*Publish release notes/ })
    .click();
  await button("Remove TASK-4").waitFor();
  await button("@Theo").waitFor();
  await button("@Ada").waitFor();
  const note = field("Add comment");
  assert(await button("Add comment").isDisabled());
  await note.fill("Include the shortcuts");
  await dependency.click();
  await page.getByRole("dialog", { name: "TASK-4", exact: true }).waitFor();
  await button("Close").click();
  assert.equal(await note.inputValue(), "Include the shortcuts");
  await note.fill("Include the shortcuts, @");
  await page.getByRole("option", { name: /Theo/ }).waitFor();
  await capture("27-mentions");
  await page.getByRole("option", { name: /Theo/ }).click();
  await note.press("Meta+Enter");
  await page
    .getByText("Include the shortcuts, @Theo", { exact: true })
    .waitFor();
  await choice("Status").getByText("Backlog", { exact: true }).waitFor();
  await capture("27-saved");
  await page.keyboard.press("Escape");
  await button("Settings").click();
  await button("Polski").press("Enter");
  await page.getByRole("group", { name: "Język", exact: true }).waitFor();
  await capture("28-language");
  await page.reload();
  await button("Zadania").click();
  assert.equal(await documentLanguage(), "pl");
  await page.locator(".dawn").waitFor({ state: "hidden" });
  await page
    .getByRole("button", { name: /TASK-5.*Publish release notes/ })
    .click();
  await page
    .getByText("Include the shortcuts, @Theo", { exact: true })
    .waitFor();
  await button("Usuń TASK-4").waitFor();
  await goalDialog
    .getByRole("combobox", { name: "Cel", exact: true })
    .getByText("Public beta")
    .waitFor();
  assert.match(await goalDialog.ariaSnapshot(), /combobox "Cel"/);
  await capture("29-comment");
  await choice("Status").click();
  await page.getByRole("option", { name: "Do zrobienia", exact: true }).click();
  await button("Dodaj do kolejki").click();
  await button("Zobacz wynik").waitFor({ timeout: 40000 });
  await button("Gotowe 5").click();
  await page
    .getByRole("button", { name: /TASK-5.*Publish release notes/ })
    .click();
  await page
    .getByRole("dialog")
    .locator("li")
    .getByText(/Verified the shortcuts in RC-18/)
    .waitFor();
  await choice("Przypisano").getByText("Ada", { exact: true }).waitFor();
  await button("Otwórz rozmowę · Theo").waitFor();
  assert.equal(
    await page
      .getByRole("dialog")
      .getByText("Folder agenta", { exact: true })
      .count(),
    0,
  );
  await capture("30-handoff");
  await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0].setSize(800, 600),
  );
  await page.waitForFunction(() => window.innerWidth === 800);
  const chatButtons = page
    .getByRole("group", { name: "Otwórz rozmowę" })
    .getByRole("button");
  const portraits = await chatButtons
    .locator("img")
    .evaluateAll((images) =>
      images.map((image) => image.naturalWidth > 0 && image.src),
    );
  assert.equal(portraits.length, 2);
  assert(portraits.every(Boolean));
  assert.notEqual(portraits[0], portraits[1]);
  const firstButton = await chatButtons.nth(0).boundingBox();
  const secondButton = await chatButtons.nth(1).boundingBox();
  assert(firstButton && secondButton);
  assert(
    secondButton.x > firstButton.x + firstButton.width ||
      secondButton.y > firstButton.y + firstButton.height,
  );
  await capture("30-handoff-narrow");
  for (const [worker, first, reply] of [
    [
      "Theo",
      "Please check the keyboard shortcuts.",
      "Added Escape. Please retest.",
    ],
    [
      "Ada",
      "The shortcut for closing the preview is missing.",
      "Verified the shortcuts in RC-18. Ready to publish.",
    ],
  ]) {
    const conversation = button("Otwórz rozmowę · " + worker);
    if (worker === "Ada") {
      await conversation.focus();
      await page.keyboard.press("Enter");
    } else {
      await conversation.click();
    }
    await transcript.getByText(first, { exact: false }).waitFor();
    await transcript.getByText(reply, { exact: false }).waitFor();
    await capture("30-chat-" + worker);
    await page
      .getByRole("button", { name: /TASK-5.*Publish release notes/ })
      .filter({ hasText: "Ada" })
      .click();
  }
  await page.keyboard.press("Escape");
  await app.evaluate(
    ({ BrowserWindow }, size) =>
      BrowserWindow.getAllWindows()[0].setSize(...size),
    originalSize,
  );
  await button("Statusy zadań").click();
  assert.equal(await field("waiting").inputValue(), "Oczekuje");
  await field("review").fill("Peer review");
  await button("Zapisz").click();
  await button("Ustawienia").click();
  await button("English").click();
  assert.equal(await documentLanguage(), "en");
  await page.getByRole("group", { name: "Language", exact: true }).waitFor();
  await page.keyboard.press("Escape");
  await button("Ticket statuses").click();
  assert.equal(await field("waiting").inputValue(), "Waiting");
  assert.equal(await field("review").inputValue(), "Peer review");
  await page.keyboard.press("Escape");
  await button("New ticket").click();
  await field("Title").fill("Check the draft");
  await field("Description").fill("@Theo check the draft.");
  await choice("Status").click();
  await page.getByRole("option", { name: "To do", exact: true }).click();
  await page.getByText(/Choose the first assignee/).waitFor();
  await choice("Assignee").click();
  await page.getByRole("option", { name: /Theo/ }).click();
  await button("Queue ticket").click();
  await page.getByRole("button", { name: /^Open 1/ }).click();
  await page.getByRole("button", { name: /TASK-6.*Check the draft/ }).click();
  await button("Pause work").click();
  await choice("Status").getByText("Blocked", { exact: true }).waitFor();
  await choice("Assignee").click();
  await page.getByRole("option", { name: /Ada/ }).click();
  await button("Save").click();
  await page
    .getByRole("button", { name: /TASK-6.*Check the draft.*Ada/ })
    .click();
  await capture("31-paused");
  await page.keyboard.press("Escape");
  await button("New ticket").click();
  await field("Title").fill("Test");
  await field("Description").fill("check when reopening chat");
  await choice("Status").click();
  await page.getByRole("option", { name: "Backlog", exact: true }).click();
  await button("Create ticket").click();
  await button("Office").click();
  await page.getByRole("tab", { name: "Team" }).click();
  await tiles.getByRole("button", { name: "Mira" }).click();
  await page.getByRole("tab", { name: "Chat", exact: true }).click();
  await button("New conversation").click();
  await page.getByText("Chat with Mira", { exact: true }).waitFor();
  await send(triage);
  await log.getByText(triageReply, { exact: true }).waitFor();
  assert(await replyPreview.isVisible());
  assert(await stop.isVisible());
  assert.equal((await ticket(7)).title, "Test");
  await capture("32-preview");
  writeFileSync(join(root, "next-fragment"), "");
  const updated = page.getByRole("button", {
    name: /Test chat recovery.*TASK-7.*Backlog.*Ada/,
  });
  await updated.waitFor();
  assert.equal(await replyPreview.count(), 0);
  assert.equal(await stop.count(), 0);
  await capture("32-updated");
  await updated.click();
  assert.equal(
    await page
      .getByRole("dialog")
      .locator(".chat-markdown")
      .first()
      .innerText(),
    "Reopen the chat and check that the reply appears once.",
  );
  await choice("Assignee").getByText("Ada").waitFor();
  await editorGoal.getByText("Chat quality").waitFor();
  const chatGoalId = (await ticket(7)).goalId;
  assert(chatGoalId);
  await capture("33-edited");
  await page.keyboard.press("Escape");
  await send(remove);
  await button("Delete permanently").waitFor();
  await page
    .getByText("TASK-7 · Test chat recovery", { exact: true })
    .waitFor();
  await capture("34-confirm");
  await button("Cancel").press("Enter");
  await page.getByText("Cancelled. No tickets were deleted.").waitFor();
  await updated.waitFor();
  await send(remove);
  await button("Delete permanently").click();
  await page
    .getByRole("paragraph")
    .filter({ hasText: "Deleted tickets · TASK-7" })
    .waitFor();
  assert.equal(await updated.count(), 0);
  await capture("35-deleted");
  await send(recurring);
  await page
    .getByRole("button", { name: /Backlog review.*Every 60 min/ })
    .waitFor();
  await send(adjust);
  await page
    .getByText("Updated the interval. The schedule remains paused.")
    .waitFor();
  const link = page.getByRole("button", {
    name: /Backlog review.*Every 15 min/,
  });
  await link.last().waitFor();
  await capture("36-workflow");
  await link.last().press("Enter");
  await page.getByText("Every 15 min", { exact: false }).first().waitFor();
  await button("Enable schedule").first().waitFor();
  await capture("37-board");
  await button("Office").click();
  await send(removeFlow);
  await page.getByText("Delete workflow and run history?").waitFor();
  await capture("37-confirm");
  await button("Cancel").press("Enter");
  await page.getByText("This action was cancelled.").waitFor();
  await link.last().waitFor();
  await send(removeFlow);
  await button("Confirm").click();
  await page.getByText("Backlog review was deleted.").waitFor();
  assert.equal(await link.count(), 0);
  await workingFolder("Agent folder").click();
  await button("office-bot").click();
  await workingFolder("office-bot").waitFor();
  await page.getByRole("tab", { name: "Team" }).click();
  await tiles.getByRole("button", { name: "Theo" }).click();
  await page.getByRole("tab", { name: "Chat", exact: true }).click();
  await button("Agent settings").click();
  await page.getByRole("tab", { name: "Access" }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Agent folder", exact: true })
    .click();
  await add.click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "finance", exact: true })
    .waitFor();
  await capture("40-working-folder");
  await page
    .getByRole("tabpanel", { name: "Access" })
    .getByRole("button", { name: "Close" })
    .click();
  const assign = async (name) => {
    await choice("Assignee").click();
    await page.getByRole("option", { name: new RegExp(name) }).click();
    assert.equal(await choice("Project").count(), 0);
  };
  for (const [id, folder] of [
    [8, "office-bot"],
    [9, "finance"],
  ]) {
    await button("Tickets").click();
    await button("New ticket").click();
    await field("Title").fill("Verify working folder " + id);
    await assign("Mira");
    if (id === 9) {
      await choice("Status").click();
      await page.getByRole("option", { name: "Backlog", exact: true }).click();
      await button("Create ticket").click();
      await page
        .getByRole("button", { name: /TASK-9.*Verify working folder/ })
        .click();
      await assign("Theo");
    }
    await choice("Status").click();
    await page.getByRole("option", { name: "To do", exact: true }).click();
    assert.equal(
      await page.getByRole("dialog").getByText(folder, { exact: true }).count(),
      0,
    );
    await capture("41-assigned-" + id);
    await button("Queue ticket").click();
    await page
      .getByRole("button", {
        name: new RegExp("TASK-" + id + ".*Verify working folder"),
      })
      .waitFor({ state: "hidden" });
    await button("Office").click();
    await page.getByRole("tab", { name: "Team" }).click();
    await page
      .getByRole("button", {
        name: new RegExp("TASK-" + id + ".*Verify working folder"),
      })
      .click();
    const expected = "Working in " + folder;
    await page.getByText(expected, { exact: true }).first().waitFor();
    const result = await ticket(id);
    assert.equal(result.status, "done");
    assert(result.chat.project.endsWith("/" + folder));
    assert.equal(result.note, expected);
    console.log("TASK-" + id, folder, result.note);
    await capture("42-started-" + id);
  }
  await verifyTicketHistory(page, capture, ticket);

  // A read-only answer must return to the sender before a ticket can exist.
  await button("Office").click();
  await button("New conversation").click();
  await page.getByText("Chat with Mira", { exact: true }).waitFor();
  await send(discuss);
  await page.getByText("Asking Ada", { exact: true }).waitFor();
  await stop.click();
  await page.getByText("Stopped.", { exact: true }).waitFor();
  assert.equal(await ticket(11), undefined);
  await send(discuss);
  await page.getByText("Asking Ada", { exact: true }).waitFor();
  await capture("51-consulting", { settle: 1700 });
  writeFileSync(join(root, "consultation-checked"), "");
  const prepared = page.getByRole("log").getByRole("button", {
    name: /Simplify the ticket title and description.*TASK-11/,
  });
  await prepared.waitFor();
  await page
    .getByRole("log")
    .locator("summary")
    .filter({ hasText: "Worked for" })
    .last()
    .click();
  await page.getByRole("log").getByText(criterion, { exact: true }).waitFor();
  await capture("52-continued");
  await prepared.click();
  await choice("Status").getByText("Backlog", { exact: true }).waitFor();
  const draft = await ticket(11);
  await editorGoal.getByText("Chat quality").waitFor();
  assert.equal(draft.goalId, chatGoalId);
  assert.equal(draft.agentId, null);
  assert.equal(draft.chat, null);
  assert(draft.description.includes(criterion));
  assert.equal(await ticket(12), undefined);
  await capture("53-unassigned");
  await page.keyboard.press("Escape");
  await send(retryPrompt);
  await page
    .getByText("The local client could not reach the provider.")
    .waitFor();
  await message.fill("Keep my unsent note");
  await capture("54-network-error");
  await button("Try again").press("Enter");
  await page.getByText("Release notes checked after reconnecting.").waitFor();
  assert.equal(await message.inputValue(), "Keep my unsent note");
  await capture("55-retried");
  await message.clear();
  await send(editPrompt);
  const retry = button("Try again");
  await retry.click();
  const confirmRetry = button("Continue with existing work");
  await confirmRetry.waitFor();
  await capture("56-confirm");
  await button("Cancel").click();
  await retry.waitFor();
  assert.equal(
    await transcript.getByText(editPrompt, { exact: true }).count(),
    1,
  );
  await retry.press("Enter");
  await confirmRetry.press("Enter");
  await transcript
    .getByText("Existing changes checked before continuing.")
    .waitFor();
  await capture("57-confirmed");
  await send(changeLanguage);
  await button("Apply").waitFor();
  await capture("38-action");
  await button("Apply").press("Enter");
  await page.getByText("Gotowe", { exact: true }).first().waitFor();
  await capture("39-language");
  await button("Zadania").click();
  await page.getByRole("button", { name: /^Gotowe \d/ }).click();
  await page
    .locator("details")
    .getByRole("button", { name: /TASK-10.*Verify release/ })
    .click();
  const plDialog = page.getByRole("dialog");
  const comment = plDialog.getByRole("textbox", { name: "Dodaj komentarz" });
  await comment.fill("@Mir");
  await page.getByRole("option", { name: /Mira/ }).click();
  await comment.pressSequentially("Które kanały sprawdziłaś?");
  await plDialog.getByText("@Mira przejmie to zadanie.").waitFor();
  await button("Wyślij do @Mira").waitFor();
  assert.match(await plDialog.ariaSnapshot(), /textbox "Dodaj komentarz"/);
  await waitForDialogAnimation(plDialog);
  await capture("61-message-pl");
  await comment.clear();
  assert(await button("Dodaj komentarz").isDisabled());
  await page.keyboard.press("Escape");
  assert.equal((await ticket(10)).status, "done");
  assert.deepEqual(errors, []);
  console.log("PASS", { narrow, wide, output });
}

// A returning agent keeps the prior result, interrupted work and retry together.
async function verifyTicketHistory(page, capture, ticket) {
  const button = (name) => page.getByRole("button", { name, exact: true });
  const field = (name) => page.getByRole("textbox", { name, exact: true });
  const select = async (label, name) => {
    await page.getByRole("combobox", { name: label }).click();
    await page.getByRole("option", { name }).click();
  };
  await button("Tickets").click();
  await button("New ticket").click();
  const title =
    "Verify release notes on both channels before publishing the next desktop build";
  await field("Title").fill(title);
  await field("Description").fill("## Release checks\n\n- Stable\n- Preview");
  await button("Add attachment").click();
  await button("Remove icon.png").waitFor();
  await button("Create ticket").click();
  const card = page
    .locator("details")
    .getByRole("button", { name: /TASK-10.*Verify release/ });
  await card.waitFor();
  assert.equal(await button("Start TASK-10").count(), 0);
  const stage = (label) =>
    page
      .locator("details")
      .filter({ has: page.locator("summary").filter({ hasText: label }) });
  const todo = stage("To do");
  const backlog = stage("Backlog");
  const above = await todo.boundingBox();
  const below = await backlog.boundingBox();
  assert(
    above &&
      below &&
      above.y + above.height < below.y &&
      above.width === below.width,
  );
  for (const [destination, status] of [
    [todo, "todo"],
    [backlog, "backlog"],
  ]) {
    await card.dragTo(destination.getByText("Drop a ticket here"));
    await destination.getByRole("button", { name: /TASK-10/ }).waitFor();
    assert.equal((await ticket(10)).status, status);
    await capture("43-" + status);
  }
  await card.click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("heading", { name: "Release checks" }).waitFor();
  const attachment = button("icon.png");
  await attachment.locator("img").waitFor();
  // A focused card used to have its entire outline clipped by the file grid.
  const visibleFocus = () =>
    attachment.evaluate((card) => {
      const style = window.getComputedStyle(card);
      return (
        card.matches(":focus-visible") &&
        style.outlineStyle !== "none" &&
        parseFloat(style.outlineWidth) > 0 &&
        (window.getComputedStyle(card.parentElement).overflow !== "hidden" ||
          parseFloat(style.outlineOffset) < 0)
      );
    });
  await button("Remove icon.png").press("Shift+Tab");
  assert(await visibleFocus());
  await capture("44-attachment");
  await page.keyboard.press("Enter");
  const preview = page.getByRole("dialog", { name: "icon.png" });
  await preview.locator("img").waitFor();
  await page.keyboard.press("Escape");
  await preview.waitFor({ state: "hidden" });
  // Radix restores focus after the portal unmounts.
  await attachment
    .and(page.locator(":focus-visible"))
    .waitFor({ timeout: 2000 });
  assert(await visibleFocus());
  await capture("44-focus-returned");
  await button("Remove icon.png").click();
  await button(title).click();
  await field("Title").fill("Verify release notes");
  await field("Title").press("Enter");
  await button("Edit description").click();
  await field("Description").fill("Check both release channels.");
  await select("Assignee", /Mira/);
  await button("Save").click();
  await button("Start TASK-10").waitFor();
  await capture("45-stacked");
  await button("Start TASK-10").click();
  await card.waitFor({ state: "hidden", timeout: 20000 });
  const first = await ticket(10);
  assert.equal(first.status, "done");
  assert.equal(first.files?.length ?? 0, 0);
  await page.getByRole("button", { name: /^Done \d/ }).click();
  await card.click();
  await select("Status", /^To do$/);
  await button("Queue ticket").click();
  await page.getByRole("button", { name: /^Open \d/ }).click();
  await card.click();
  for (let i = 0; i < 100 && !existsSync(join(root, "ready-to-pause")); i++) {
    await page.waitForTimeout(100);
  }
  assert(existsSync(join(root, "ready-to-pause")));
  await button("Pause work").click();
  const attempts = dialog
    .getByRole("group", { name: "Open conversation" })
    .getByRole("button");
  await attempts.first().waitFor();
  await dialog.getByText("Stopped", { exact: true }).first().waitFor();
  assert.equal(await attempts.count(), 1);
  const review = dialog.getByRole("button", { name: /Review changes/ });
  await review.waitFor();
  await capture("46-attempts");
  await review.click();
  const diff = page.getByRole("dialog", { name: "Code review" });
  await diff
    .getByText(/Preview channel verified/)
    .first()
    .waitFor();
  const scope = diff.getByRole("combobox", { name: "Review scope" });
  const parallel = diff.getByText("parallel.md", { exact: true });
  await parallel.waitFor();
  await capture("46-diff");
  await scope.selectOption({ index: 1 });
  await parallel.waitFor({ state: "hidden" });
  await diff
    .getByText(/Preview channel verified/)
    .first()
    .waitFor();
  await capture("46-commit");
  await scope.selectOption({ index: 0 });
  await parallel.waitFor();
  await page.keyboard.press("Escape");
  await diff.waitFor({ state: "hidden" });
  await attempts.first().press("Enter");
  await page
    .getByRole("log")
    .getByText("Validated both release channels.", { exact: true })
    .first()
    .waitFor();

  // A newer manual chat with the ticket attached must not displace or
  // duplicate the worker shortcut. Both conversations remain searchable.
  await button("New conversation").click();
  await page.getByText("Chat with Mira", { exact: true }).waitFor();
  await button("Add attachment").click();
  await page.getByRole("menuitem", { name: "Ticket" }).click();
  await page
    .getByRole("dialog", { name: "Attach ticket" })
    .getByRole("button", { name: /TASK-10.*Verify release notes/ })
    .click();
  const message = field("Message your agent…");
  await message.fill("Summarize the release checks.");
  await message.press("Enter");
  const log = page.getByRole("log");
  await log.getByText("Session reply").waitFor();
  await log
    .getByRole("button", { name: "TASK-10 Verify release notes" })
    .click();
  await button("Open conversation · Mira").waitFor();
  assert.equal(await attempts.count(), 1);
  await capture("47-worker-shortcut");
  await button("Open conversation · Mira").press("Enter");
  await log
    .getByText("Validated both release channels.", { exact: true })
    .waitFor();

  await page.getByRole("tab", { name: "Team" }).click();
  const search = page.getByRole("searchbox");
  await search.fill("TASK-9999");
  await page.getByText("No matching conversations.").waitFor();
  await search.fill("TASK-10");
  const rows = page
    .getByRole("list", { name: "Chat history" })
    .getByRole("button");
  await rows.nth(1).waitFor();
  assert.equal(await rows.count(), 2);
  await capture("47-search");
  await rows.first().click();
  await page
    .getByRole("log")
    .getByText("Validated both release channels.", { exact: true })
    .first()
    .waitFor();
  await page
    .getByRole("log")
    .getByRole("button", { name: "TASK-10 Verify release notes", exact: true })
    .click();
  const interrupted = await ticket(10);
  assert.equal(interrupted.recovery.reason, "stopped");
  await dialog.getByRole("button", { name: "Resume work" }).press("Enter");
  await dialog
    .locator("li")
    .getByText("Resumed with the existing preview check.")
    .waitFor({ timeout: 20000 });
  assert.equal((await ticket(10)).chat.thread, interrupted.chat.thread);
  assert.equal(await attempts.count(), 1);
  await capture("48-resumed");
  await page.keyboard.press("Escape");

  // A report linked from a result comment stays available after reopening the ticket.
  await page.getByRole("button", { name: /^Done \d/ }).click();
  await page.getByRole("button", { name: /TASK-4.*Verify streaming/ }).click();
  await dialog
    .locator(".chat-markdown")
    .getByText(/RC-17 · Reopened/)
    .waitFor();
  const draft = field("Add comment");
  const source = dialog.getByRole("button", { name: "Checkout.md" });
  await draft.fill("Check the cancellation steps before publishing.");
  await source.scrollIntoViewIfNeeded();
  await waitForDialogAnimation(dialog);
  await capture("49-comment");
  await source.click();
  const report = page.getByRole("dialog", {
    name: "Shared/reports/Checkout.md",
  });
  await report.getByRole("heading", { name: "RC-17 report" }).waitFor();
  await waitForDialogAnimation(report);
  await capture("50-report");
  const screenshot = report.getByRole("button", { name: "After Esc" });
  await screenshot.press("Enter");
  const linked = page.getByRole("dialog", {
    name: "Shared/reports/after Esc.png",
  });
  await linked.locator("img").waitFor();
  await waitForDialogAnimation(linked);
  await capture("50-screenshot");
  await page.keyboard.press("Escape");
  await linked.waitFor({ state: "hidden" });
  await screenshot
    .and(page.locator(":focus-visible"))
    .waitFor({ timeout: 2000 });
  await report.getByRole("button", { name: "Unavailable" }).click();
  const missing = page.getByRole("dialog", {
    name: "Shared/reports/missing.png",
  });
  await missing.getByRole("alert").waitFor();
  await page.keyboard.press("Escape");
  await missing.waitFor({ state: "hidden" });
  await report
    .getByRole("button", { name: "Unavailable" })
    .and(page.locator(":focus"))
    .waitFor({ timeout: 2000 });
  await page.keyboard.press("Escape");
  await report.waitFor({ state: "hidden" });
  await source.and(page.locator(":focus")).waitFor({ timeout: 2000 });
  assert.equal(
    await draft.inputValue(),
    "Check the cancellation steps before publishing.",
  );
  await capture("50-returned");
  await draft.clear();
  await page.keyboard.press("Escape");

  // Asking on a completed ticket used to leave a passive note. Manually
  // requeuing it ran the original assignment again and hid the answer in Done.
  await card.click();
  await draft.fill("@Mir");
  await page.getByRole("option", { name: /Mira/, selected: true }).waitFor();
  await draft.press("Tab");
  await draft.pressSequentially(followUp.slice("@Mira ".length));
  await dialog.getByText("@Mira will pick up this ticket.").waitFor();
  assert.match(await dialog.ariaSnapshot(), /textbox "Add comment"/);
  assert.match(await dialog.ariaSnapshot(), /button "Send to @Mira"/);
  await waitForDialogAnimation(dialog);
  await capture("58-message");
  await draft.press("Meta+Enter");
  await dialog.locator("li").getByText(explanation, { exact: true }).waitFor();
  await button("Mark as done").waitFor();
  const answered = await ticket(10);
  assert.equal(answered.chat.thread, interrupted.chat.thread);
  assert.equal(answered.status, "todo");
  assert.equal(answered.agentId, "me");
  assert.equal(answered.activity.at(-2).text, followUp);
  assert.equal(answered.activity.at(-1).text, explanation);
  await capture("59-reply");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: /^Open \d/ }).click();
  await card.getByText("Reply from Mira").waitFor();
  await capture("60-returned-ticket");
  await card.click();
  await button("Mark as done").click();
  await dialog.waitFor({ state: "hidden" });
  assert.equal((await ticket(10)).status, "done");
}

let app;
try {
  installCLI();
  const env = {
    ...process.env,
    CLAUDE_CONFIG_DIR: join(root, "claude-config"),
    PATH: root + delimiter + process.env.PATH,
  };
  delete env.ELECTRON_RENDERER_URL;
  const executablePath = resolve(
    desktop,
    target === "x64" ? "mac" : "mac-arm64",
    build.productName + ".app",
    "Contents/MacOS",
    build.productName,
  );
  // An ad-hoc build must never request the installed app's login keychain.
  const args = ["--use-mock-keychain", "--user-data-dir=" + profile];
  // Hosted Intel Macs can lack a usable GPU. Keep the 3D office in the test.
  if (process.env.GITHUB_ACTIONS === "true" && target === "x64")
    args.push("--use-angle=swiftshader");
  app = await _electron.launch({
    timeout: 90000,
    executablePath,
    env,
    args,
  });
  const actual = await app.evaluate(() => process.arch);
  console.log(
    `Electron ${actual}, requested ${target}, Node ${process.arch}`,
    output,
  );
  assert.equal(actual, target, "Unexpected packaged Electron architecture");
  // Only the native OS dialogs are stubbed. All selections cross the actual preload and main process.
  const paths = ["office-bot", "finance"].map((name) => join(root, name));
  for (const path of paths) mkdirSync(path);
  const brief = join(root, "Brief.md");
  writeFileSync(brief, "# Team brief");
  paths.push(brief, brief, ...paths, resolve("src/renderer/public/icon.png"));
  await app.evaluate(({ dialog }, folders) => {
    dialog.showOpenDialog = async () => ({
      canceled: false,
      filePaths: [folders.shift()],
    });
    dialog.showMessageBox = async () => ({ response: 0 });
  }, paths);
  await verify(await app.firstWindow());
} catch (error) {
  if (app?.windows().length)
    await app.windows()[0].screenshot({ path: join(output, "failure.png") });
  console.error(output);
  throw error;
} finally {
  await app?.close();
  rmSync(root, { recursive: true, force: true });
}
