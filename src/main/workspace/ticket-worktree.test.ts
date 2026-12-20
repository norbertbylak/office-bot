import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { it, expect } from "vitest";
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
