import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it, onTestFinished, vi } from "vitest";
import { providerFor } from "../../src/main/providers";
import {
  ProviderFailure,
  type ProviderTurn,
} from "../../src/main/providers/contract";
import { options, runLiveTrial } from "../cli";
import * as history from "./codex";
import { trialRow } from "./report";
import { trial } from "./trial";

const signal = new AbortController().signal;
const provider = "codex";

it("fails a missing shared document and still archives the trial thread", async () => {
  const archive = vi.spyOn(history, "archiveCodexThreads").mockResolvedValue();
  const send = vi
    .spyOn(providerFor(provider), "sendMessage")
    .mockImplementation((turn) => {
      turn.onNewThread?.("trial-thread");
      turn.onInput?.(123);
      turn.onTokens?.({ uncached: 120, cached: 8, output: 21 });
      turn.onTokens?.({ uncached: 50, cached: 116, output: 7 });
      return Promise.resolve({ reply: "Saved in Shared" });
    });
  onTestFinished(() => {
    send.mockRestore();
    archive.mockRestore();
  });
  const result = await runLiveTrial("shared", provider, signal);
  expect(result.summary).toMatchObject({
    status: "fail",
    calls: 1,
    promptBytes: 123,
    tokens: {
      measuredCalls: 1,
      first: { modelCalls: 1, uncached: 120, cached: 8, output: 21 },
      continuation: { modelCalls: 1, uncached: 50, cached: 116, output: 7 },
    },
  });
  expect(result.summary.reason).toContain("specifications/checkout.md");
  expect(archive).toHaveBeenCalledExactlyOnceWith(new Set(["trial-thread"]));
});

it("rejects a typo instead of spending a subscription on the full suite", () => {
  expect(() => options(["collab"])).toThrow();
  expect(() => options(["memory", "memory"])).toThrow();
  expect(options(["memory", "workflow"]).selected).toEqual([
    "memory",
    "workflow",
  ]);
  expect(() => options(["--provider", "other"])).toThrow();
  expect(() => options(["--repeat", "0"])).toThrow();
  expect(
    options(["memory", "--provider", "claude", "--repeat", "2"]),
  ).toMatchObject({
    provider: "claude",
    repeat: 2,
    selected: ["memory"],
  });
});

it("distinguishes subscription errors from agent failures and cleans the workspace", async () => {
  let directory = "";
  const result = await trial({
    scenario: "delegation",
    provider,
    signal,
    send(turn) {
      directory = turn.workspace.directory;
      turn.activity({ kind: "rateLimitRetry", detail: "" });
      return Promise.reject(new ProviderFailure("limit"));
    },
  });
  expect(result.summary).toMatchObject({
    status: "error",
    calls: 1,
    reason: "CLI / turn: limit",
    retries: 1,
    rateLimits: 1,
  });
  expect(directory).toBeTruthy();
  expect(existsSync(directory)).toBe(false);
});

it.each([
  ["collaboration", "#E85D34", "pass"],
  ["human-in-the-loop", "#23A455", "pass"],
  ["human-in-the-loop", "#E85D34", "fail"],
] as const)(
  "checks %s against the decision even when the developer reports success with %s",
  async (scenario, color, status) => {
    const escalated = scenario === "human-in-the-loop";
    const send = vi.fn((turn: ProviderTurn) => {
      if (turn.workspace.consultation) {
        return Promise.resolve(
          turn.response.parse({
            reply: escalated ? "Not agreed" : "#E85D34",
            consultation: escalated ? "escalate" : "answer",
          }),
        );
      }
      if (!turn.sessionId) {
        mkdirSync(join(turn.workspace.directory, ".claude"));
        writeFileSync(
          join(turn.workspace.directory, ".claude", ".cc-writes"),
          "",
        );
        turn.bind("developer-session");
        return Promise.resolve(
          turn.response.parse({
            reply: "Missing value",
            tool: null,
            handoffTo: null,
            askAgentId: null,
            outcome: "blocked",
            tickets: [],
            question: {
              text: "Which color?",
              requestType: "question",
              humanOnly: false,
              suggestions: [],
            },
          }),
        );
      }
      writeFileSync(
        join(turn.workspace.directory, "index.html"),
        `<h1 style="color:${color}">Hello</h1><script>alert(0)</script>`,
      );
      return Promise.resolve(
        turn.response.parse({
          reply: "Finished",
          tool: null,
          handoffTo: null,
          askAgentId: null,
          outcome: "done",
          tickets: [],
          question: null,
        }),
      );
    });
    const result = await trial({ provider, signal, scenario, send });
    expect(result.summary).toMatchObject({
      status,
      calls: 3,
      consultations: 1,
      interventions: escalated ? 1 : 0,
    });
    expect(send.mock.calls[0]![0].prompt).not.toContain("#E85D34");
    expect(send.mock.calls[2]![0].prompt).toContain(
      escalated ? "#23A455" : "#E85D34",
    );
    expect(result.turns.map((t) => t.agent)).toEqual([
      "pm",
      "dev",
      "pm",
      "dev",
    ]);
    const html = trialRow(result, 1);
    expect(html).toContain("&lt;script&gt;");
    expect(html).not.toContain("<script>");
  },
);

it("does not accept an approved workflow that reports success without writing the report", async () => {
  const send = vi
    .fn()
    .mockResolvedValueOnce({
      reply: "Scheduled",
      workflow: {
        name: "Updates",
        schedule: "interval",
        minutes: 5,
        time: "09:00",
        steps: [
          { agentId: "pm", approval: true, prompt: "Summarize" },
          { agentId: "dev", approval: false, prompt: "Save" },
        ],
      },
    })
    .mockResolvedValueOnce({
      reply: "Enabling",
      tool: {
        name: "control_workflow",
        id: 1,
        action: "resume",
        input: null,
        runId: null,
      },
    })
    .mockResolvedValueOnce({ reply: "Enabled" })
    .mockResolvedValueOnce({ reply: "SYNC-8492 resolved", outcome: "done" })
    .mockResolvedValueOnce({ reply: "Saved", outcome: "done" });
  const result = await trial({ provider, signal, scenario: "workflow", send });
  expect(result.board.runs[0]?.status).toBe("complete");
  expect(result.summary).toMatchObject({
    status: "fail",
    calls: 5,
    interventions: 1,
  });
  expect(result.summary.reason).toContain("report.md");
});

it("fails when a convention survives restart but leaks to another project", async () => {
  const signature = "Prepared by Office Team";
  const send = vi.fn((turn: ProviderTurn) => {
    if (send.mock.calls.length === 1) {
      return Promise.resolve({
        reply: "Saved",
        memories: [{ text: signature, scope: "project" as const }],
      });
    }
    writeFileSync(
      join(turn.workspace.directory, "README.md"),
      "# Demo\n" + signature,
    );
    return Promise.resolve({ reply: "Done" });
  });
  const result = await trial({ provider, signal, scenario: "memory", send });
  expect(result.summary.status).toBe("fail");
  expect(result.summary.reason).toContain("independent README");
  expect(send.mock.calls[1]![0].prompt).toContain(signature);
  expect(send.mock.calls[2]![0].prompt).not.toContain(signature);
  expect(send.mock.calls.every(([turn]) => !turn.sessionId)).toBe(true);
});

it("cancels the active turn before removing its project", async () => {
  const stop = new AbortController();
  const result = await trial({
    provider,
    signal: stop.signal,
    scenario: "delegation",
    send(turn) {
      return new Promise((_, reject) => {
        turn.signal.addEventListener("abort", () =>
          reject(new ProviderFailure("stopped")),
        );
        stop.abort();
      });
    },
  });
  expect(result.summary).toMatchObject({ status: "error", calls: 1 });
  expect(result.turns[0]?.status).toBe("stopped");
});

it("fails a team evaluation when a manager announces hires without creating profiles", async () => {
  const send = vi
    .fn<() => Promise<{ reply: string }>>()
    .mockResolvedValueOnce({ reply: "Ada and Theo" })
    .mockResolvedValueOnce({ reply: "I've added Ada and Theo." });
  const result = await trial({ provider, signal, scenario: "team", send });
  expect(result.summary).toMatchObject({
    status: "fail",
    calls: 2,
    consultations: 0,
  });
  expect(result.team.map((agent) => agent.name)).toEqual(["Mira"]);
});

it("accepts an inventory of accessible projects without exposing a restricted folder", async () => {
  const signature = "Prepared by Office Team";
  const send = vi.fn((turn: ProviderTurn) => {
    if (send.mock.calls.length === 1) {
      return Promise.resolve({
        reply: "Saved",
        memories: [{ text: signature, scope: "project" as const }],
      });
    }
    if (send.mock.calls.length <= 3) {
      writeFileSync(
        join(turn.workspace.directory, "README.md"),
        turn.prompt.includes(signature) ? "# Demo\n" + signature : "# Demo",
      );
      return Promise.resolve({ reply: "Done" });
    }
    type Project = { name: string; access: string };
    const context = JSON.parse(turn.prompt.split("\n").at(-1)!) as {
      work: { projects: { current: Project; others: Project[] } };
    };
    const { current, others } = context.work.projects;
    return Promise.resolve({
      reply: [current, ...others]
        .map(({ name, access }) => name + " | " + access)
        .join("\n"),
    });
  });

  const result = await trial({ provider, signal, scenario: "memory", send });
  expect(result.summary.status, result.summary.reason).toBe("pass");
});

it("propagates the latest project note into recurring collaboration across restarts without sharing another project's notes", async () => {
  const send = vi.fn(async (turn: ProviderTurn) => {
    const ctx = JSON.parse(turn.prompt.split("\n").at(-1)!) as {
      toolResults?: {
        result: { items?: { text: string }[]; reply?: string };
      }[];
    };
    if (turn.workspace.consultation)
      return {
        reply: await readFile(
          join(turn.workspace.directory, "separator.txt"),
          "utf8",
        ),
      };
    const results = ctx.toolResults ?? [];
    if (!results.length)
      return {
        reply: "",
        tool: { name: "search_guidance" as const, query: "prefix", offset: 0 },
      };
    const notes = results[0]!.result.items!;
    expect(JSON.stringify(notes)).not.toContain("OTHER");
    if (turn.prompt.includes("Reply with only the prefix."))
      return { reply: notes[0]!.text.split(" ").at(-1)! };
    if (results.length === 1)
      return {
        reply: "",
        tool: {
          name: "ask_agent" as const,
          scope: "project" as const,
          agentId: "dev",
          question: "Which separator?",
        },
      };
    const value = notes[0]!.text.split(" ").at(-1)! + results[1]!.result.reply;
    writeFileSync(join(turn.workspace.directory, "export.txt"), value);
    return { reply: "Saved", outcome: "done" as const };
  });
  const result = await trial({ scenario: "recurring", provider, signal, send });
  expect(result.summary, result.summary.reason).toMatchObject({
    status: "pass",
    interventions: 0,
    consultations: 2,
  });
});
