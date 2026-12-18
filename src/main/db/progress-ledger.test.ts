import { expect, it } from "vitest";
import { address, setup, task, flow } from "../work/work-fixture";
import { WorkspaceStore } from "./workspace-store";
import { officeActivity } from "./office-activity";

it("keeps fractions out of the wallet, sums short turns once and caps daily team time", () => {
  const { store } = setup();
  const thread = store.newChat(address);
  function work(
    id: string,
    duration: number,
    status: "complete" | "stopped" = "complete",
  ) {
    const request = { ...address, id, thread, text: "Prepare release notes" };
    store.start(request, "codex");
    store.db
      .prepare("UPDATE turn_work SET started_at=? WHERE turn=?")
      .run(Date.now() - duration, id);
    store.finish(request, status);
    store.finish(request, "complete");
  }
  work("one", 300000);
  work("cancelled", 600000, "stopped");
  expect(store.progress.read().balance).toBe(20);
  work("two", 300000);
  expect(store.progress.read().balance).toBe(21);
  work("three", 6000000);
  expect(store.progress.read().balance).toBe(28);
  store.db.exec("UPDATE work_days SET day='2024-01-01'");
  work("tomorrow", 600000);
  expect(store.progress.read()).toMatchObject({
    balance: 29,
    todayMinutes: 10,
  });
});

it("grants the memory reward only when at least one fact is saved", () => {
  const { store } = setup();
  const thread = store.newChat(address);
  function save(id: string, facts: string[]) {
    const request = { ...address, id, thread, text: "Preferences" };
    store.start(request, "codex");
    store.finish(request, "complete", {
      memories: facts.map((text) => ({ scope: "agent", text })),
    });
  }
  save("invalid", ["   "]);
  expect(store.progress.read().completed).toEqual(["chat"]);
  save("valid", ["", "Use pnpm", "Run tests"]);
  save("repeat", ["Use pnpm"]);
  expect(store.memories(address)).toHaveLength(2);
  expect(store.progress.read().balance).toBe(40);
});

it("rejects unearned purchases and restores paid items and dismissed tips after restart", () => {
  const { store, path } = setup();
  const seed = store.office();
  const ledger = store.progress;
  const buy = { type: "buy", item: "plant" } as const;
  expect(() => ledger.change(buy)).toThrow("Not enough");
  expect(() => ledger.change({ type: "place", item: "plant" })).toThrow(
    "not owned",
  );
  const request = {
    ...address,
    id: "one",
    thread: store.newChat(address),
    text: "Hello",
  };
  store.start(request, "codex");
  store.finish(request, "complete");
  ledger.change(buy);
  ledger.change(buy);
  ledger.change({ type: "store", item: "plant" });
  ledger.change({ type: "dismiss" });
  store.db.close();
  const reopened = new WorkspaceStore(path);
  try {
    reopened.open(seed);
    expect(reopened.progress.read()).toMatchObject({
      balance: 0,
      placed: [],
      owned: ["plant"],
      dismissed: true,
    });
    reopened.progress.change({ type: "place", item: "plant" });
    expect(reopened.progress.read()).toMatchObject({
      balance: 0,
      placed: ["plant"],
    });
  } finally {
    reopened.db.close();
  }
});

it("ignores backlog entries and records a result only when completed work is opened", async () => {
  const { store, dispatch, idle, provider } = setup();
  provider.mockResolvedValue({ reply: "Ready", outcome: "done", memories: [] });
  dispatch.change({ type: "ticket", draft: { ...task, status: "backlog" } });
  const result = { type: "viewResult", ticketId: 1 } as const;
  expect(() => store.progress.change(result)).toThrow("Result unavailable");
  expect(store.progress.read().balance).toBe(0);
  dispatch.change({ type: "queue", tickets: [{ id: 1, version: 1 }] });
  expect(officeActivity(store.db)[0]).toMatchObject({
    ticketId: 1,
    agentId: "dev",
    status: "running",
  });
  await idle();
  expect(store.progress.read().completed).toEqual(["delegate"]);
  store.progress.change(result);
  store.progress.change(result);
  expect(store.progress.read().balance).toBe(60);
});

it("awards automation after the final approval, never for a waiting run", async () => {
  const { store, dispatch, idle, work } = setup();
  dispatch.change({
    type: "workflow",
    draft: { ...flow, steps: [flow.steps[0]!] },
    enabled: false,
  });
  dispatch.change({ type: "run", current: work.flows.get(1) });
  await idle();
  expect(store.progress.read().completed).toEqual([]);
  dispatch.change({
    type: "answerTicket",
    current: work.tickets.get(1),
    reply: { choice: "approve", comment: "" },
  });
  expect(store.progress.read().completed).toEqual(["automation"]);
});
