import { mkdirSync, realpathSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { expect, it } from "vitest";
import { WorkspaceStore } from "../../db/workspace-store";
import { ProviderFailure } from "../../providers/contract";
import { jobRequest } from "../job";
import { setup, task } from "../work-fixture";

it("resumes a failed edit in its actual folder once, with a review and no repeated user message", async () => {
  const { store, work, dispatch, idle, path, provider } = setup();
  const project = join(realpathSync(dirname(path)), "release");
  mkdirSync(project);
  const agentId = "dev";
  const home = store.access.current(agentId);
  store.addProject({ agentId, project: home }, project);
  provider
    .mockImplementationOnce(({ workspace, activity }) => {
      writeFileSync(join(workspace.directory, "release.md"), "preview");
      activity({ kind: "edit", detail: "release.md" });
      activity({ kind: "retry", detail: "network" });
      return Promise.reject(new ProviderFailure("limit"));
    })
    .mockResolvedValueOnce({ outcome: "done", reply: "Released" });
  dispatch.change({ type: "ticket", draft: task });
  await idle();
  const [blocked] = work.board().tickets;
  expect(blocked).toMatchObject({
    status: "blocked",
    recovery: {
      reason: "limit",
      lastStep: { kind: "edit", detail: "release.md" },
      review: { summary: { files: 1 } },
    },
  });
  const chat = blocked!.chat!;
  store.selectLocation(chat, home);
  const command = { type: "resumeTicket", current: blocked! } as const;
  dispatch.change(command);
  expect(() => work.change(command)).toThrow("Stale change");
  await idle();
  dispatch.tick();
  expect(provider).toHaveBeenCalledTimes(2);
  const turn = provider.mock.calls[1]![0];
  expect(turn.workspace.directory).toBe(project);
  expect(JSON.parse(turn.prompt.split("\n").at(-1)!)).toMatchObject({
    work: { recovery: { reason: "limit", changedFiles: ["release.md"] } },
  });
  expect(store.access.current(agentId)).toBe(home);
  expect(work.tickets.get(1)).toMatchObject({ status: "done", chat });
  expect(store.conversations.transcript(chat).turns.map((t) => t.text)).toEqual(
    ["", ""],
  );
  expect(work.board().tickets[0]?.recovery).toBeUndefined();
});

it("recovers a crash without replay, ignores later manual messages and isolates a replacement worker", () => {
  const { store, work, path } = setup();
  work.change({ type: "ticket", draft: task });
  const [job] = work.queuedJobs();
  const request = jobRequest(job!);
  store.start(request, "codex", job);
  store.conversations.activity(request.id, {
    kind: "command",
    detail: "check release",
  });
  store.db.close();
  const reopened = new WorkspaceStore(path);
  try {
    const current = reopened.work.tickets.get(1);
    expect(current.status).toBe("blocked");
    expect([...reopened.work.queuedJobs()]).toHaveLength(0);
    const manual = { ...request, id: "manual", text: "Look up status" };
    reopened.start(manual, "codex");
    reopened.finish(manual, "complete", { reply: "OK" });
    expect(reopened.work.board().tickets[0]?.recovery).toMatchObject({
      reason: "interrupted",
      lastStep: { detail: "check release" },
    });
    reopened.work.change({
      type: "ticket",
      current,
      draft: { ...task, agentId: "lead" },
    });
    const [replacement] = reopened.work.queuedJobs();
    expect(replacement).not.toHaveProperty("recovery");
    expect(jobRequest(replacement!).thread).not.toBe(request.thread);
  } finally {
    reopened.db.close();
  }
});

it("does not bypass missing access on resume or leak a prior project to a provider", async () => {
  const { work, store, dispatch, path, provider, idle } = setup();
  const project = join(realpathSync(dirname(path)), "private");
  mkdirSync(project);
  const agentId = "dev";
  store.addProject(
    { agentId, project: store.access.current(agentId) },
    project,
  );
  provider.mockRejectedValueOnce(new ProviderFailure("failed"));
  dispatch.change({ type: "ticket", draft: task });
  await idle();
  store.access.change({ kind: "agent", agentId, project, level: "none" });
  dispatch.change({ type: "resumeTicket", current: work.tickets.get(1) });
  expect(provider).toHaveBeenCalledTimes(1);
  expect(work.board().tickets[0]).toMatchObject({
    status: "blocked",
    recovery: { reason: "access" },
  });
});
