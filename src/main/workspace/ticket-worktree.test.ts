import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { it, expect } from "vitest";
import { claudePermissions } from "../providers/claude/permissions";
import { codexPermissions } from "../providers/codex/permissions";
import { address, setup, task } from "../work/work-fixture";
import { ticketCheckout } from "./ticket-worktree";

function repository(path: string) {
  const root = realpathSync(dirname(path));
  const project = join(root, "repo");
  mkdirSync(project);
  const git = (...args: string[]) =>
    execFileSync(
      "git",
      [
        "-c",
        "user.name=Test",
        "-c",
        "user.email=test@example.com",
        "-c",
        "commit.gpgSign=false",
        ...args,
      ],
      { cwd: project, encoding: "utf8" },
    ).trim();
  git("init", "-q", "-b", "main");
  return { root, project, git };
}

it("isolates two ticket edits, keeps the owner's checkout dirty and reuses the first tree across handoff and chat", async () => {
  const { path, store, work, dispatch, idle, provider, chat } = setup();
  const { project, git } = repository(path);
  const file = (cwd: string) => join(cwd, "example.txt");
  writeFileSync(file(project), "initial");
  git("add", ".");
  git("commit", "-qm", "initial");
  writeFileSync(file(project), "local draft");
  store.addProject(
    { agentId: "dev", project: store.access.current("dev") },
    project,
  );
  const directories: string[] = [];
  const contents: string[] = [];
  provider.mockImplementation(({ workspace }) => {
    const { directory } = workspace;
    directories.push(directory);
    contents.push(readFileSync(file(directory), "utf8"));
    writeFileSync(file(directory), "edit " + directories.length);
    return Promise.resolve(
      directories.length === 1
        ? { outcome: "handoff", handoffTo: "lead", reply: "Check this" }
        : { outcome: "done", reply: "Checked" },
    );
  });
  dispatch.change({ type: "ticket", draft: { ...task, project } });
  await idle();
  dispatch.tick();
  await idle();
  const first = work.tickets.get(1);
  expect(first).toMatchObject({ status: "done", worktreeProject: project });
  store.selectLocation(address, project);
  chat.sendMessage({ ...first.chat!, id: "follow-up", text: "Check again" });
  await idle();
  dispatch.change({ type: "ticket", draft: { ...task, project } });
  await idle();
  expect(directories.slice(1, 3)).toEqual([directories[0], directories[0]]);
  expect(directories[3]).not.toBe(directories[0]);
  expect(contents).toEqual(["initial", "edit 1", "edit 2", "initial"]);
  work.change({
    type: "deleteTicket",
    current: first,
    position: first.activity!.length,
  });
  chat.sendMessage({
    ...first.chat!,
    id: "after-delete",
    text: "One more edit",
  });
  await idle();
  expect(directories[4]).toBe(directories[0]);
  expect(contents[4]).toBe("edit 3");
  git("worktree", "remove", "--force", directories[0]!);
  chat.sendMessage({ ...first.chat!, id: "missing-tree", text: "Retry" });
  await idle();
  expect(provider).toHaveBeenCalledTimes(5);
  expect(git("branch", "--show-current")).toBe("main");
  expect(readFileSync(file(project), "utf8")).toBe("local draft");
});

it("does not expand a subfolder grant or create a branch for an empty repository", async () => {
  const { path } = setup();
  const { root, project } = repository(path);
  expect(await ticketCheckout(root, project, 1, true)).toBeUndefined();
  const folder = join(project, "src");
  mkdirSync(folder);
  expect(await ticketCheckout(root, folder, 1, true)).toBeUndefined();
});

it("grants both restricted CLIs read-only Git metadata without exposing the owner checkout", async () => {
  const { path, store, dispatch, idle, provider } = setup();
  const { project, git } = repository(path);
  git("commit", "--allow-empty", "-qm", "initial");
  store.addProject(
    { agentId: "dev", project: store.access.current("dev") },
    project,
  );
  store.access.change({
    kind: "execution",
    capability: "fullAccess",
    enabled: false,
  });
  provider.mockResolvedValueOnce({ outcome: "done", reply: "Ready" });
  dispatch.change({ type: "ticket", draft: { ...task, project } });
  await idle();

  const { workspace } = provider.mock.calls[0]![0];
  const metadata = join(project, ".git");
  const codex = codexPermissions(workspace).join(" ");
  expect(codex).toContain(JSON.stringify(metadata) + '="read"');
  expect(codex).not.toContain(JSON.stringify(project));
  expect(codex).toContain('GIT_CONFIG_GLOBAL="/dev/null"');
  const settings = claudePermissions(workspace, "/scratch", "/usr/bin")[1]!;
  const includesMetadata: unknown = expect.arrayContaining([metadata]);
  expect(settings).not.toContain(JSON.stringify(project));
  expect(JSON.parse(settings)).toMatchObject({
    sandbox: {
      filesystem: {
        allowRead: includesMetadata,
        denyWrite: includesMetadata,
      },
    },
    permissions: { additionalDirectories: [] },
    env: { GIT_CONFIG_GLOBAL: "/dev/null" },
  });
});

it("keeps a follow-up in the non-Git project selected by use_project", async () => {
  const { path, store, work, dispatch, idle, provider } = setup();
  const { root, project, git } = repository(path);
  git("commit", "--allow-empty", "-qm", "initial");
  const other = join(root, "docs");
  mkdirSync(other);
  const dev = { agentId: "dev", project };
  store.addProject({ ...dev, project: store.access.current("dev") }, project);
  store.addProject(dev, other, "write", false);
  provider
    .mockResolvedValueOnce({
      reply: "",
      tool: { name: "use_project", project: "docs" },
    })
    .mockResolvedValueOnce({ outcome: "done", reply: "Opened docs" })
    .mockImplementationOnce(({ workspace }) => {
      writeFileSync(join(workspace.directory, "note.txt"), "Updated");
      return Promise.resolve({ outcome: "done", reply: "Saved" });
    });
  dispatch.change({ type: "ticket", draft: { ...task, project } });
  await idle();
  const current = work.tickets.get(1);
  expect(current.chat?.project).toBe(other);
  dispatch.change({
    type: "comment",
    current,
    position: current.activity!.length,
    text: "@dev Save the note",
    mentions: [{ agentId: "dev", name: "dev", start: 0 }],
    recipientId: "dev",
  });
  await idle();
  const checkout = provider.mock.calls[0]![0].workspace.directory;
  expect(provider.mock.calls[2]![0].workspace.directory).toBe(other);
  expect(readFileSync(join(other, "note.txt"), "utf8")).toBe("Updated");
  expect(git("-C", checkout, "status", "--porcelain")).toBe("");
  expect(git("status", "--porcelain")).toBe("");
  expect(work.tickets.get(1)).toMatchObject({
    worktreeProject: null,
    chat: current.chat,
  });
  expect(work.tickets.forWorkerThread(current.chat!.thread, project)?.id).toBe(
    1,
  );
});

it("blocks an unregistered Git source before creating a branch, copying files or calling the provider", async () => {
  const { path, store, work, dispatch, idle, provider } = setup();
  const { root, project, git } = repository(path);
  writeFileSync(join(project, "private.txt"), "outside the project");
  git("add", ".");
  git("commit", "-qm", "initial");
  const unrelated = join(root, "unrelated");
  mkdirSync(unrelated);
  writeFileSync(
    join(unrelated, ".git"),
    "gitdir: " + join(project, ".git") + "\n",
  );
  store.addProject(
    { agentId: "dev", project: store.access.current("dev") },
    unrelated,
  );
  store.access.change({
    kind: "execution",
    capability: "fullAccess",
    enabled: false,
  });

  dispatch.change({ type: "ticket", draft: { ...task, project: unrelated } });
  await idle();

  expect(provider).not.toHaveBeenCalled();
  expect(work.tickets.get(1).status).toBe("blocked");
  expect(git("branch", "--list", "office-bot/*")).toBe("");
  expect(existsSync(join(root, "Worktrees"))).toBe(false);
});

it("rechecks the linked source registration before reopening an existing checkout", async () => {
  const { path, store, work, dispatch, idle, provider, chat } = setup();
  const { root, project, git } = repository(path);
  git("commit", "--allow-empty", "-qm", "initial");
  const linked = join(root, "linked");
  git("worktree", "add", "-q", "-b", "linked", linked);
  const metadata = join(project, ".git");
  store.addProject(
    { agentId: "dev", project: store.access.current("dev") },
    linked,
  );
  provider.mockResolvedValueOnce({ outcome: "done", reply: "Ready" });
  dispatch.change({ type: "ticket", draft: { ...task, project: linked } });
  await idle();
  const tree = provider.mock.calls[0]![0].workspace.worktree;
  expect(tree?.gitDirectory).toBe(metadata);
  expect(await ticketCheckout(root, linked, 1, false)).toEqual(tree);

  git("worktree", "remove", linked);
  mkdirSync(linked);
  writeFileSync(join(linked, ".git"), "gitdir: " + metadata + "\n");
  await expect(ticketCheckout(root, linked, 1, false)).rejects.toThrow(
    "Unregistered worktree source",
  );
  chat.sendMessage({
    ...work.tickets.get(1).chat!,
    id: "after-unregister",
    text: "Check again",
  });
  await idle();
  expect(provider).toHaveBeenCalledTimes(1);
});

it("identifies a prerequisite's separate branch without inheriting its uncommitted edits", async () => {
  const { path, store, dispatch, idle, provider } = setup();
  const { project, git } = repository(path);
  writeFileSync(join(project, "notes"), "baseline");
  git("add", ".");
  git("commit", "-qm", "base");
  store.addProject(
    { agentId: "dev", project: store.access.current("dev") },
    project,
  );
  provider
    .mockImplementationOnce(({ workspace }) => {
      writeFileSync(join(workspace.directory, "notes"), "in progress");
      return Promise.resolve({ reply: "Ready", outcome: "done" });
    })
    .mockResolvedValueOnce({ reply: "Checked", outcome: "done" });
  dispatch.change({ type: "ticket", draft: { ...task, project } });
  await idle();
  dispatch.change({
    type: "ticket",
    draft: { ...task, project, dependsOn: [1] },
  });
  await idle();
  const [first, second] = provider.mock.calls.map(([call]) => call);
  expect(first!.prompt).not.toContain("otherTicketBranches");
  expect(second!.prompt).toContain(first!.workspace.worktree!.branch);
  expect(readFileSync(join(second!.workspace.directory, "notes"), "utf8")).toBe(
    "baseline",
  );
});
