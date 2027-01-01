import { it, expect } from "vitest";
import { WorkspaceStore } from "../../db/workspace-store";
import type { StepDraft } from "#shared/work/workflows";
import { setup, flow, answer, address } from "../work-fixture";

const agent: StepDraft = {
  agentId: "lead",
  prompt: "Review result",
  approval: false,
};
const script = (prompt: string): StepDraft => ({
  ...agent,
  kind: "script",
  prompt,
});
const condition = (prompt: string): StepDraft => ({
  ...agent,
  kind: "condition",
  prompt,
});
const cursor = script(`echo '{"output":"revision-1","state":{"cursor":"1"}}'`);
const draft = { ...flow, steps: [cursor, condition("changed"), agent] };

it("checks for changes without calling a model, retries unsuccessful reviews and scopes cursors per flow", async () => {
  const { work, dispatch, provider, idle, path, store } = setup();
  work.change({ type: "workflow", draft, enabled: false });
  work.change({ type: "workflow", draft, enabled: false });
  const run = async (id: number) => {
    dispatch.change({ type: "run", current: work.flows.get(id) });
    await idle();
  };
  provider.mockResolvedValueOnce({ ...answer, outcome: "blocked" });
  await run(1);
  expect(work.runs.get(1).status).toBe("failed");
  expect(work.flows.get(1).state).toBeUndefined();
  provider
    .mockResolvedValueOnce({
      ...answer,
      tool: { name: "set_workflow_state", key: "reviewedBy", value: "lead" },
    })
    .mockResolvedValueOnce({ ...answer, outcome: "done" });
  await run(1);
  expect(work.runs.get(2).status).toBe("complete");
  expect(work.flows.get(1).state).toEqual({ cursor: "1", reviewedBy: "lead" });
  expect(work.flows.get(2).state).toBeUndefined();
  const context = (
    JSON.parse(provider.mock.calls[1]![0].prompt.split("\n").at(-1)!) as {
      work: { previousOutput: unknown; workflowState: unknown };
    }
  ).work;
  expect(context.previousOutput).toEqual({
    source: "script",
    text: "revision-1",
    approvedByUser: false,
  });
  expect(context.workflowState).toEqual({ cursor: "1" });
  const approved = work.flows.get(1);
  work.change(
    {
      type: "workflow",
      current: approved,
      draft: { ...approved, minutes: 20 },
      enabled: false,
    },
    Date.now(),
    "lead",
  );
  expect(work.flows.get(1).needsReview).toBe(false);
  await run(1);
  expect(work.runs.get(3)).toMatchObject({ status: "skipped", chats: [] });
  expect(provider).toHaveBeenCalledTimes(3);
  await run(2);
  expect(provider).toHaveBeenCalledTimes(4);
  store.db.close();
  const reopened = new WorkspaceStore(path);
  try {
    expect(reopened.work.flows.get(1).state).toEqual({
      cursor: "1",
      reviewedBy: "lead",
    });
    expect(reopened.work.flows.get(1).checkpoints).toBeDefined();
    reopened.work.change({
      type: "workflow",
      current: reopened.work.flows.get(1),
      draft: { ...draft, steps: [agent] },
      enabled: false,
    });
    expect(reopened.work.flows.get(1).state).toBeUndefined();
  } finally {
    reopened.db.close();
  }
});

it("requires owner review before running a proposed script, even after an agent asks to resume", async () => {
  const { work, dispatch, provider, idle, store } = setup();
  const request = {
    ...address,
    id: "suggest",
    thread: store.newChat(address),
    text: "Create a check",
  };
  store.start(request, "codex");
  store.finish(request, "complete", {
    workflow: {
      ...draft,
      steps: [{ ...cursor, project: "" }],
      enabled: true,
      runNow: true,
    },
  });
  const current = work.flows.get(1);
  expect(current).toMatchObject({ needsReview: true, next: null });
  expect(work.runs.list()).toEqual([]);
  expect(() => work.change({ type: "run", current })).toThrow();
  expect(() => work.change({ type: "resume", current })).toThrow();
  work.change({ type: "workflow", current, draft: current, enabled: false });
  dispatch.change({ type: "run", current: work.flows.get(1) });
  await idle();
  expect(work.runs.get(1)).toMatchObject({
    status: "complete",
    summary: "revision-1",
    chats: [],
  });
  expect(provider).not.toHaveBeenCalled();
  work.change(
    { type: "workflow", current: work.flows.get(1), draft, enabled: true },
    Date.now(),
    "lead",
  );
  expect(work.flows.get(1)).toMatchObject({ needsReview: true, next: null });
});

it("skips empty results, never commits partial state after shell failure, and stops a running command", async () => {
  const { work, dispatch, provider, idle } = setup();
  async function run(steps: StepDraft[], id: number, cancel = false) {
    work.change({
      type: "workflow",
      draft: { ...flow, steps },
      enabled: false,
    });
    dispatch.change({ type: "run", current: work.flows.get(id) });
    if (cancel) dispatch.change({ type: "cancel", runId: id });
    await idle();
    return work.runs.get(id);
  }
  expect(
    await run([script("echo '[]'"), condition("truthy"), agent], 1),
  ).toMatchObject({ status: "skipped", chats: [] });
  expect(await run([cursor, script("exit 7"), agent], 2)).toMatchObject({
    status: "failed",
    scriptError: "exit",
    exitCode: 7,
  });
  expect(work.flows.get(2).state).toBeUndefined();
  expect(await run([script("sleep 10"), agent], 3, true)).toMatchObject({
    status: "stopped",
  });
  expect(
    await run(
      [cursor, script('echo "$OFFICE_BOT_INPUT $OFFICE_BOT_STATE"')],
      4,
    ),
  ).toMatchObject({ status: "complete", summary: 'revision-1 {"cursor":"1"}' });
  expect(
    await run([script("echo false"), condition("falsy")], 5),
  ).toMatchObject({ status: "complete" });
  expect(provider).not.toHaveBeenCalled();
});

it("does not bypass full-access restrictions or allow a script to continue under changed permissions", async () => {
  const { store, work, dispatch, provider, idle } = setup();
  const access = {
    kind: "execution",
    agentId: "lead",
    capability: "fullAccess",
    enabled: false,
  } as const;
  work.change({
    type: "workflow",
    draft: { ...draft, steps: [script("sleep 5"), agent] },
    enabled: false,
  });
  const run = () =>
    dispatch.change({ type: "run", current: work.flows.get(1) });
  run();
  expect(() => store.access.change(access)).toThrow("Project in use");
  dispatch.change({ type: "cancel", runId: 1 });
  await idle();
  store.access.change(access);
  run();
  await idle();
  expect(work.runs.get(2)).toMatchObject({ status: "workspace", chats: [] });
  expect(provider).not.toHaveBeenCalled();
});

it("keeps the approved check, schedule and cursor only across downstream agent text changes", () => {
  const { work } = setup();
  work.change({ type: "workflow", draft, enabled: true }, 100);
  const state = { heads: "seen" };
  const checkpoints = { "1": "last" };
  work.flows.save({ ...work.flows.get(1), state, checkpoints });
  function edit(steps: StepDraft[]) {
    work.change(
      {
        type: "workflow",
        current: work.flows.get(1),
        draft: { ...draft, steps },
        enabled: true,
      },
      200,
      "lead",
    );
    return work.flows.get(1);
  }
  const rewrite = { ...agent, prompt: "Summarize real issues" };
  const updated = edit([cursor, condition("changed"), rewrite]);
  expect(updated).toMatchObject({ state, checkpoints, needsReview: false });
  expect(updated.next).toBe(100 + flow.minutes * 60_000);
  const changed = edit([script("echo new"), condition("changed"), rewrite]);
  expect(changed).toMatchObject({ needsReview: true, next: null });
  expect(changed.state).toBeUndefined();
  expect(changed.checkpoints).toBeUndefined();
  expect(
    edit([script("echo new"), condition("changed"), agent]).needsReview,
  ).toBe(true);
});

it("requires fresh script approval when instructions supplying its input change", () => {
  const { work } = setup();
  work.change({
    type: "workflow",
    draft: { ...flow, steps: [agent, cursor] },
    enabled: true,
  });
  work.change(
    {
      type: "workflow",
      draft: { ...flow, steps: [{ ...agent, prompt: "New input" }, cursor] },
      current: work.flows.get(1),
      enabled: true,
    },
    500,
    "lead",
  );
  expect(work.flows.get(1)).toMatchObject({ needsReview: true, next: null });
});

it("passes one manual target as data without changing later runs, script code or gates", async () => {
  const { work, dispatch, idle, provider } = setup();
  const steps = [
    script('printf "%s/%s" "$OFFICE_BOT_TRIGGER" "$OFFICE_BOT_RUN_INPUT"'),
    agent,
  ];
  work.change({ type: "workflow", draft: { ...flow, steps }, enabled: false });
  const current = work.flows.get(1);
  const input = "$(echo evaluated)";
  provider.mockResolvedValue({ ...answer, outcome: "done" });
  dispatch.change({ type: "run", current, input });
  await idle();
  dispatch.change({ type: "run", current });
  await idle();
  const [first, second] = provider.mock.calls.map(([call]) => call.prompt);
  expect(first).toContain("manual/" + input);
  expect(second).not.toContain(input);
  expect(work.flows.get(1).steps[0]?.prompt).toBe(steps[0]?.prompt);
  expect(() =>
    dispatch.change({ type: "run", current, input: "x".repeat(2001) }),
  ).toThrow();
});
