import { execFileSync } from "node:child_process";
import {
  realpathSync,
  mkdirSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { expect, it } from "vitest";
import { reviewCommits } from "./commits";
import { compare } from "./compare";
import { snapshot } from "./snapshot";
import { WorkspaceStore } from "../db/workspace-store";
import { address, answer, setup } from "../work/work-fixture";

it("keeps the final delta of each turn across further edits and restarts without exposing it in another thread", async () => {
  const { chat, provider, store, path, idle } = setup();
  const project = realpathSync(dirname(path)) + "/repo";
  mkdirSync(join(project, "src"), { recursive: true });
  const file = join(project, "src", "index.ts");
  writeFileSync(file, "const alreadyEdited = 1;\nexport const limit = 2;\n");
  writeFileSync(join(project, "src", "local.ts"), "unchanged");
  store.addProject(address, project);
  const own = { ...address, project };
  const thread = store.newChat(own);
  const request = { ...own, thread, id: "initial", text: "Update the limit" };
  provider.mockImplementationOnce(({ workspace }) => {
    expect(workspace.directory).toBe(project);
    writeFileSync(file, "intermediate");
    writeFileSync(file, "const alreadyEdited = 1;\nexport const limit = 3;\n");
    writeFileSync(join(project, "empty.ts"), "");
    return Promise.resolve(answer);
  });
  chat.sendMessage(request);
  await idle();
  expect(store.chat(own, thread).turns[0]?.review).toEqual({
    files: 2,
    added: 1,
    removed: 1,
    partial: false,
  });
  provider.mockImplementationOnce(() => {
    unlinkSync(file);
    return Promise.reject(new Error("CLI disconnected after a write"));
  });
  chat.sendMessage({ ...request, id: "later" });
  await idle();
  expect(store.chat(own, thread).turns[1]).toMatchObject({
    status: "failed",
    review: { files: 1, removed: 2 },
  });
  const other = store.newChat(own);
  store.db.close();
  const reopened = new WorkspaceStore(path);
  try {
    expect(
      reopened.conversations.review(request, "initial").files,
    ).toMatchObject([
      { path: "empty.ts", status: "created" },
      {
        path: "src/index.ts",
        status: "modified",
        blocks: [
          { kind: "context", text: "const alreadyEdited = 1;\n" },
          { kind: "deletion", text: "export const limit = 2;\n" },
          { kind: "addition", text: "export const limit = 3;\n" },
        ],
      },
    ]);
    expect(() =>
      reopened.conversations.review({ ...own, thread: other }, "initial"),
    ).toThrow();
    expect(() =>
      reopened.conversations.review(
        { ...request, project: "/other" },
        "initial",
      ),
    ).toThrow();
  } finally {
    reopened.db.close();
  }
});

it("keeps ignored files, secrets, symlinks and binary contents out of persisted text", async () => {
  const { chat, store, provider, idle, path } = setup();
  const request = {
    ...address,
    id: "safe",
    thread: store.newChat(address),
    text: "Add files",
  };
  provider.mockImplementationOnce(({ workspace: { directory } }) => {
    mkdirSync(join(directory, "example"));
    writeFileSync(join(directory, "example", ".gitignore"), "ignored.txt\n");
    writeFileSync(join(directory, "example", "ignored.txt"), "hidden");
    writeFileSync(join(directory, ".env.local"), "hidden");
    writeFileSync(join(directory, "private.key"), "hidden");
    writeFileSync(join(directory, "icon.png"), Buffer.from("\0hidden"));
    writeFileSync(join(directory, "large.ts"), "hidden".repeat(40000));
    symlinkSync(path, join(directory, "link"));
    return Promise.resolve(answer);
  });
  chat.sendMessage(request);
  await idle();
  const review = store.conversations.review(request, request.id);
  expect(review.files).toMatchObject([
    { path: "example/.gitignore" },
    { path: "icon.png", unavailable: "binary", blocks: [] },
    { path: "large.ts", unavailable: "large", blocks: [] },
  ]);
  expect(JSON.stringify(review)).not.toContain("hidden");
});

it("separates parallel commits and keeps overlapping edits to the same file in folder changes", async () => {
  const { path } = setup();
  const cwd = join(realpathSync(dirname(path)), "parallel");
  mkdirSync(cwd);
  const git = (...args: string[]) =>
    execFileSync(
      "git",
      [
        "-c",
        "user.name=Test",
        "-c",
        "user.email=test@example.invalid",
        "-c",
        "commit.gpgsign=false",
        "-c",
        "core.hooksPath=/dev/null",
        ...args,
      ],
      { cwd, encoding: "utf8" },
    ).trim();
  const commit = (title: string) => {
    git("add", ".");
    git("commit", "-qm", title);
    return git("rev-parse", "HEAD");
  };
  git("init", "-q");
  const mixed = join(cwd, "both.ts");
  writeFileSync(mixed, "initial");
  commit("initial");
  const started = Date.now();
  const before = await snapshot(cwd);
  writeFileSync(mixed, "first");
  writeFileSync(join(cwd, "AGENTS.md"), "Rules\n");
  const docs = commit("docs");
  writeFileSync(mixed, "second");
  writeFileSync(join(cwd, "app.ts"), "export const code = true;\n");
  const code = commit("app");
  const review = compare(before, await snapshot(cwd));
  expect(review.files).toHaveLength(3);
  const finished = Date.now();
  expect(await reviewCommits(cwd, review, started, finished)).toEqual([
    { id: code, paths: ["app.ts"], partial: true },
    { id: docs, paths: ["AGENTS.md"], partial: true },
  ]);
  expect(
    await reviewCommits(cwd, review, started - 60000, started - 5000),
  ).toEqual([]);
});
