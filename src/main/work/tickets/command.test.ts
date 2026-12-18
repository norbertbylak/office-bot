import { expect, it, vi } from "vitest";
import { answerApproval as codexApproval } from "../../providers/codex/approvals";
import { answerApproval as claudeApproval } from "../../providers/claude/approvals";
import type { ProviderTurn } from "../../providers/contract";
import { setup, task } from "../work-fixture";

const command = "node sample.cjs";
const done = { reply: "Finished", outcome: "done" } as const;

async function execute(turn: ProviderTurn) {
  const result = await codexApproval(
    {
      method: "item/commandExecution/requestApproval",
      params: { command, cwd: turn.workspace.directory },
    },
    turn,
    turn.signal,
  );
  return result?.decision;
}

it("inherits the worker policy without interpreting a ticket description as a command grant", async () => {
  const { provider, dispatch, idle, chat } = setup();
  const results: unknown[] = [];
  provider.mockImplementationOnce(async (turn) => {
    results.push(await execute(turn));
    return done;
  });
  dispatch.change({ type: "ticket", draft: task });
  await idle();
  expect(provider.mock.calls[0]![0].workspace).toMatchObject({
    fullAccess: true,
    computerUse: true,
    automatic: true,
  });
  expect(results).toEqual(["accept"]);
  expect(chat.requests.list()).toEqual([]);
});

it.each(["once", "deny", "stop"] as const)(
  "uses one live request for a manual ticket operation and invalidates it on %s",
  async (action) => {
    const { store, provider, dispatch, idle, chat, work } = setup();
    store.access.change({
      kind: "execution",
      agentId: "dev",
      capability: "automatic",
      enabled: false,
    });
    const results: unknown[] = [];
    provider.mockImplementationOnce(async (turn) => {
      results.push(await execute(turn));
      return done;
    });
    dispatch.change({
      type: "ticket",
      draft: { ...task, description: "Command: " + command },
    });
    await vi.waitFor(() => expect(chat.requests.list()).toHaveLength(1));
    const pending = chat.requests.list()[0]!;
    expect(pending.question.split("\n")[0]).toBe(command);
    if (action === "stop")
      dispatch.change({ type: "pauseTicket", current: work.tickets.get(1) });
    else chat.requests.decide(pending.id, action);
    await idle();
    expect(() => chat.requests.decide(pending.id, "once")).toThrow();
    expect(results).toEqual([action === "once" ? "accept" : "decline"]);
    expect(chat.requests.list()).toEqual([]);
    expect(work.tickets.get(1).status).toBe(
      action === "stop" ? "blocked" : "done",
    );
  },
);

it("keeps agent restrictions and refuses detached or unsandboxed Claude operations", async () => {
  const { store, dispatch, provider, idle } = setup();
  for (const capability of ["fullAccess", "computerUse", "automatic"] as const)
    store.access.change({
      kind: "execution",
      agentId: "dev",
      capability,
      enabled: false,
    });
  const approve = vi.fn().mockResolvedValue(true);
  const results: string[] = [];
  provider.mockImplementationOnce(async (turn) => {
    for (const extra of [
      { run_in_background: true },
      { dangerouslyDisableSandbox: true },
      {},
    ]) {
      const response = await claudeApproval(
        {
          subtype: "can_use_tool",
          tool_name: "Bash",
          input: { command, ...extra },
        },
        { ...turn, approve },
        turn.signal,
      );
      results.push(response.behavior);
    }
    return done;
  });
  dispatch.change({ type: "ticket", draft: task });
  await idle();
  expect(provider.mock.calls[0]![0].workspace).toMatchObject({
    fullAccess: false,
    computerUse: false,
    automatic: false,
  });
  expect(results).toEqual(["deny", "deny", "allow"]);
  expect(approve).toHaveBeenCalledTimes(1);
});
