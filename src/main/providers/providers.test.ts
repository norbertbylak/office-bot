import type { ProviderTurn } from "./contract";
import { SessionUnavailable } from "./contract";
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { onTestFinished, afterEach, expect, it, vi } from "vitest";
import { checkConnections, providerAccounts } from "./accounts";
import { answerFormats } from "./answer";
import { providerFor, shutdownProviders } from "./index";

it("shows both CLI versions until confirmation, then skips unused probes on normal launches", async () => {
  const check = vi
    .fn<ReturnType<typeof providerAccounts>["check"]>()
    .mockResolvedValue("ready");
  const version = vi
    .fn<ReturnType<typeof providerAccounts>["version"]>()
    .mockResolvedValue("2.0.1");
  const accounts = { check, version };
  expect(await checkConnections(accounts, true)).toEqual({
    connections: [
      { provider: "codex", state: "ready", version: "2.0.1" },
      { provider: "claude", state: "ready", version: "2.0.1" },
    ],
  });
  check.mockClear();
  version.mockClear();
  expect(await checkConnections(accounts, false)).toEqual({
    provider: "codex",
  });
  expect(check).toHaveBeenCalledTimes(1);
  expect(version).not.toHaveBeenCalled();
  check.mockResolvedValueOnce("missing");
  expect(await checkConnections(accounts, false)).toEqual({
    provider: "claude",
  });
  check.mockResolvedValueOnce("login").mockResolvedValueOnce("missing");
  version
    .mockResolvedValueOnce("1.1.1")
    .mockRejectedValueOnce(new Error("not found"));
  expect(await checkConnections(accounts, false)).toEqual({
    connections: [
      { provider: "codex", state: "login", version: "1.1.1" },
      { provider: "claude", state: "missing", version: null },
    ],
  });
});

afterEach(() => {
  shutdownProviders();
  vi.unstubAllEnvs();
});

it.skipIf(process.platform === "win32")(
  "rejects Codex API keys and signed-out Claude sessions before sending any project content",
  async () => {
    const dir = mkdtempSync(join(tmpdir(), "office-bot-auth-"));
    vi.stubEnv("PATH", dir);
    vi.stubEnv("CLAUDE_CONFIG_DIR", dir);
    vi.stubEnv("OPENAI_API_KEY", "test-only");
    vi.stubEnv("ANTHROPIC_API_KEY", undefined);
    try {
      for (const [provider, status, exit] of [
        ["codex", "Logged in using an API key", 0],
        ["claude", JSON.stringify({ loggedIn: false, authMethod: "none" }), 1],
      ] as const) {
        vi.stubEnv(
          "ANTHROPIC_API_KEY",
          provider === "codex" ? "test-only" : undefined,
        );
        // A leaked key or an inference invocation takes a deliberately different exit.
        const script = [
          "#!/bin/sh",
          'test -z "$OPENAI_API_KEY$ANTHROPIC_API_KEY" || exit 80',
          'case "$*" in *status*) ;; *) exit 81;; esac',
          "echo '" + status + "'",
          "exit " + exit,
        ].join("\n");
        writeFileSync(join(dir, provider), script, { mode: 0o700 });
        const accounts = providerAccounts(new AbortController().signal);
        expect(await accounts.check(provider)).toBe(
          provider === "codex" ? "account" : "login",
        );
        await expect(
          providerFor(provider).sendMessage({
            workspace: { directory: dir, fullAccess: false },
            response: answerFormats.chat,
            prompt: "project message",
            signal: new AbortController().signal,
            bind: vi.fn(),
            activity: vi.fn(),
          }),
        ).rejects.toMatchObject({ status: "login" });
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  },
);

const cli = it.skipIf(process.platform === "win32");

cli(
  "blocks non-subscription Claude accounts before a turn and recovers after login",
  async () => {
    const { dir, send } = fixture("claude");
    const config = join(dir, "account.json");
    const accounts = providerAccounts(new AbortController().signal);
    for (const invalid of [
      { authMethod: "api_key" },
      { apiProvider: "bedrock" },
      { subscriptionType: null },
    ]) {
      writeFileSync(config, JSON.stringify(invalid));
      expect(await accounts.check("claude"), JSON.stringify(invalid)).toBe(
        "account",
      );
      await expect(send("private content")).rejects.toMatchObject({
        status: "login",
      });
      expect(await accounts.readInfo("claude")).toMatchObject({
        models: [],
        windows: [],
      });
    }
    writeFileSync(config, "{}");
    expect(await accounts.check("claude")).toBe("ready");
    expect(await accounts.readInfo("claude")).toMatchObject({
      models: [{ id: "default" }],
      windows: [
        { period: "fiveHours", remaining: 83 },
        { period: "week", remaining: 56 },
      ],
    });
    await send("allowed");
    expect(requests(dir)).toHaveLength(1);
  },
);

cli(
  "does not mistake malformed account output or a network failure for a missing login",
  async () => {
    const { dir } = fixture("codex");
    const file = join(dir, "codex");
    const accounts = providerAccounts(new AbortController().signal);
    writeFileSync(file, "#!/bin/sh\necho unexpected");
    expect(await accounts.check("codex")).toBe("invalidResponse");
    writeFileSync(file, "#!/bin/sh\necho ECONNREFUSED >&2\nexit 1");
    expect(await accounts.check("codex")).toBe("networkError");
    writeFileSync(file, "#!/bin/sh\necho 'Not logged in' >&2\nexit 1");
    expect(await accounts.check("codex")).toBe("login");
  },
);
cli(
  "isolates keys and settings and retires a Claude process after an account switch",
  async () => {
    const { dir, send } = fixture("claude");
    for (const key of [
      "OPENAI_API_KEY",
      "ANTHROPIC_API_KEY",
      "ANTHROPIC_AUTH_TOKEN",
      "CLAUDE_CODE_USE_BEDROCK",
    ])
      vi.stubEnv(key, "fixture-only");
    writeFileSync(
      join(dir, "settings.json"),
      JSON.stringify({
        apiKeyHelper: "/opt/tools/lookup",
        hooks: { SessionStart: ["untrusted"] },
        permissions: { allow: ["Bash"] },
      }),
    );
    const bind = vi.fn<ProviderTurn["bind"]>();
    await send("first", { bind });
    const sessionId = bind.mock.calls[0]![0];
    writeFileSync(join(dir, "account.json"), JSON.stringify({ orgId: "new" }));
    await send("second", { sessionId });
    const rows = requests(dir);
    expect(rows).toHaveLength(2);
    expect(rows[0]!.pid).not.toBe(rows[1]!.pid);
    for (const { args } of rows) {
      expect(args[args.indexOf("--setting-sources") + 1]).toBe("");
      const settings: unknown = JSON.parse(
        args[args.indexOf("--settings") + 1]!,
      );
      expect(settings).toMatchObject({
        disableAllHooks: true,
        sandbox: { enabled: true },
        permissions: { allow: [] },
      });
      expect(settings).not.toHaveProperty("apiKeyHelper");
      expect(settings).not.toHaveProperty("hooks");
    }
  },
);

cli.each(["codex", "claude"] as const)(
  "keeps the active %s session and publishes only visible activity",
  async (provider) => {
    const { dir, send } = fixture(provider);
    const bind = vi.fn<(id: string) => void>();
    const activity = vi.fn<ProviderTurn["activity"]>();
    const model = {
      id: provider === "codex" ? "example-codex" : "sonnet",
      effort: "high",
      fast: provider === "codex",
    };
    const options = { model, bind, activity };
    await expect(send("hello", options)).resolves.toMatchObject({
      reply: "Session reply",
    });
    const id = bind.mock.calls[0]![0];
    const followUp = 'Check the current folder.\n{"user":"line two"}';
    await expect(
      send(followUp, { ...options, sessionId: id }),
    ).resolves.toMatchObject({
      reply: "Session reply",
    });
    expect(bind.mock.calls).toEqual([[id], [id]]);
    expect(activity).toHaveBeenCalledWith({ kind: "resume", detail: "" });
    expect(JSON.stringify(activity.mock.calls)).not.toContain(
      "private fixture data",
    );
    const rows = requests(dir);
    const logged = rows[1]!;
    expect(rows).toHaveLength(2);
    expect(rows[1]!.pid).toBe(rows[0]!.pid);
    if (provider === "codex") {
      expect(
        readFileSync(join(dir, "threads.jsonl"), "utf8").trim().split("\n"),
      ).toHaveLength(1);
      // A resume must not override a manual move in the Codex sidebar.
      const moves = readFileSync(join(dir, "moves.jsonl"), "utf8").trim();
      expect(JSON.parse(moves)).toEqual({
        threadId: id,
        sectionId: "office",
      });
      expect(logged).toMatchObject({
        params: {
          input: [{ type: "text", text: followUp }],
          outputSchema: answerFormats.chat.schema,
          threadId: id,
          model: model.id,
          effort: "high",
          serviceTier: "fast",
        },
      });
      expect(
        activity.mock.calls.filter(([step]) => step.kind === "read"),
      ).toHaveLength(2);
      expect(activity).toHaveBeenCalledWith({
        kind: "read",
        detail: "README.md",
      });
      expect(activity).toHaveBeenCalledWith({
        kind: "summary",
        detail: "Checked the project instructions.",
      });
    } else {
      expect(logged.input).toMatchObject({
        message: { content: [{ type: "text", text: followUp }] },
      });
      const { args } = logged;
      expect(JSON.parse(args[args.indexOf("--json-schema") + 1]!)).toEqual(
        answerFormats.chat.schema,
      );
      for (const [flag, value] of [
        ["--session-id", id],
        ["--input-format", "stream-json"],
        ["--effort", "high"],
        ["--model", "sonnet"],
      ] as const)
        expect(args[args.indexOf(flag) + 1]).toBe(value);
      expect(activity).toHaveBeenCalledWith({
        kind: "tool",
        detail: "Bash",
      });
    }
  },
);

cli.each(["codex", "claude"] as const)(
  "restores full input after %s compaction and counts a repeated usage event once",
  async (provider) => {
    const { dir, send } = fixture(provider);
    const bind = vi.fn<ProviderTurn["bind"]>();
    const onTokens = vi.fn();
    const onInput = vi.fn();
    const options = {
      bind,
      onInput,
      onTokens,
      sessionInput(previous) {
        return {
          snapshot: { profile: "agent", work: "board", memories: "facts" },
          prompt: previous ? "compact probe" : "full request",
          images: [],
        };
      },
    } satisfies Partial<ProviderTurn>;
    await send("full request", options);
    const sessionId = bind.mock.calls[0]![0];
    await send("full request", { ...options, sessionId });
    await send("full request", { ...options, sessionId });
    expect(onTokens).toHaveBeenCalledExactlyOnceWith({
      uncached: 30,
      cached: 70,
      output: 12,
    });
    expect(onInput.mock.calls.flat()).toEqual([12, 13, 12]);
    const rows = requests(dir);
    expect(rows).toHaveLength(3);
    for (const [index, text] of [
      "full request",
      "compact probe",
      "full request",
    ].entries()) {
      if (provider === "codex")
        expect(rows[index]).toMatchObject({ params: { input: [{ text }] } });
      else
        expect(rows[index]).toMatchObject({
          input: { message: { content: [{ text }] } },
        });
    }
  },
);

function requests(dir: string) {
  return readFileSync(join(dir, "requests.jsonl"), "utf8")
    .trim()
    .split("\n")
    .map(
      (row) =>
        JSON.parse(row) as { pid: number; args: string[]; input: unknown },
    );
}

function fixture(provider: "codex" | "claude") {
  const dir = mkdtempSync(join(tmpdir(), "runtime-"));
  vi.stubEnv("PATH", dir);
  vi.stubEnv("CLAUDE_CONFIG_DIR", dir);
  vi.stubEnv("ANTHROPIC_API_KEY", undefined);
  vi.stubEnv("CLAUDE_CODE_USE_BEDROCK", undefined);
  writeFileSync(
    join(dir, provider),
    "#!" +
      process.execPath +
      "\n" +
      readFileSync(resolve("tests/fixtures/subscription-cli.mjs"), "utf8"),
    { mode: 0o700 },
  );
  onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
  const send = (prompt: string, overrides: Partial<ProviderTurn> = {}) =>
    providerFor(provider).sendMessage({
      workspace: { directory: dir, fullAccess: false },
      response: answerFormats.chat,
      signal: AbortSignal.timeout(5000),
      prompt,
      bind: vi.fn(),
      activity: vi.fn(),
      ...overrides,
    });
  return { dir, send };
}

cli.each(["codex", "claude"] as const)(
  "switches the %s schema when a desktop conversation continues on a phone and back",
  async (provider) => {
    const { dir, send } = fixture(provider);
    const bind = vi.fn<ProviderTurn["bind"]>();
    const modes = ["manager", "mobile", "manager"] as const;
    for (const [index, mode] of modes.entries()) {
      const prompt = "Delete TASK-1";
      const response = answerFormats[mode];
      await send(prompt, {
        bind,
        response,
        sessionId: bind.mock.calls[0]?.[0],
      });
      const row = requests(dir)[index]!;
      if (provider === "codex") {
        expect(row).toMatchObject({
          params: { input: [{ text: prompt }], outputSchema: response.schema },
        });
      } else {
        expect(row.input).toMatchObject({
          message: { content: [{ text: prompt }] },
        });
        expect(
          JSON.parse(row.args[row.args.indexOf("--json-schema") + 1]!),
        ).toEqual(response.schema);
      }
    }
  },
);

cli(
  "keeps a one-off Codex consultation out of history beside a read-only chat",
  async () => {
    const { dir, send } = fixture("codex");
    const workspace = { directory: dir, fullAccess: false, readOnly: true };
    const bind = vi.fn<ProviderTurn["bind"]>();
    const onNewThread = vi.fn();
    await expect(
      send("echo advice", {
        workspace: { ...workspace, consultation: true },
        bind,
        onNewThread,
      }),
    ).resolves.toMatchObject({ reply: "echo advice" });
    expect(bind).not.toHaveBeenCalled();
    expect(onNewThread).not.toHaveBeenCalled();
    await send("hello", { workspace, bind });
    expect(bind).toHaveBeenCalledTimes(1);
    const threadId = bind.mock.calls[0]![0];
    const threads = readFileSync(join(dir, "threads.jsonl"), "utf8")
      .trim()
      .split("\n")
      .map((row): unknown => JSON.parse(row));
    expect(threads).toMatchObject([
      { params: { ephemeral: true } },
      { threadId, params: { ephemeral: false } },
    ]);
    expect(JSON.parse(readFileSync(join(dir, "moves.jsonl"), "utf8"))).toEqual({
      threadId,
      sectionId: "office",
    });
  },
);

cli(
  "bounds Codex instruction discovery to the selected workspace on start and resume",
  async () => {
    const { dir, send } = fixture("codex");
    const directory = mkdtempSync(join(dir, "project-"));
    const workspace = { directory, fullAccess: false };
    const bind = vi.fn<ProviderTurn["bind"]>();
    const onNewThread = vi.fn();
    await send("first", { workspace, bind, onNewThread });
    shutdownProviders();
    const sessionId = bind.mock.calls[0]![0];
    await send("again", { workspace, sessionId, onNewThread });
    expect(onNewThread).toHaveBeenCalledExactlyOnceWith(sessionId);
    expect(existsSync(join(directory, "moves.jsonl"))).toBe(false);

    const calls = requests(directory);
    expect(calls).toHaveLength(2);
    for (const { args } of calls) {
      expect(args).toContain("project_root_markers=[]");
      const binary =
        process.platform === "linux"
          ? JSON.stringify(realpathSync(join(dir, "codex"))) + '="read",'
          : "";
      expect(args).toContain(
        `permissions.office.filesystem={":minimal"="read",${binary}${JSON.stringify(directory)}="write"}`,
      );
    }
  },
);

cli(
  "routes concurrent threads on one server and interrupts only the stopped turn",
  async () => {
    const { dir, send } = fixture("codex");
    const stop = new AbortController();
    const bind = vi.fn<ProviderTurn["bind"]>();
    let started!: () => void;
    const ready = new Promise<void>((resolve) => {
      started = resolve;
    });
    const first = send("hold", {
      signal: stop.signal,
      bind,
      activity(step) {
        if (step.kind === "read") started();
      },
    });
    await Promise.race([ready, first]);
    await expect(send("echo second")).resolves.toMatchObject({
      reply: "echo second",
    });
    stop.abort();
    await expect(first).rejects.toThrow();
    expect(
      JSON.parse(readFileSync(join(dir, "interrupts.jsonl"), "utf8")),
    ).toMatchObject({ threadId: bind.mock.calls[0]![0] });
    await expect(send("echo third")).resolves.toMatchObject({
      reply: "echo third",
    });
    expect(new Set(requests(dir).map((r) => r.pid)).size).toBe(1);
  },
);

cli(
  "interrupts a turn even when Stop races with its acknowledgement",
  async () => {
    const { dir, send } = fixture("codex");
    const stop = new AbortController();
    await expect(
      send("delayed ack", {
        signal: stop.signal,
        bind: () => queueMicrotask(() => stop.abort()),
      }),
    ).rejects.toThrow();
    expect(
      JSON.parse(readFileSync(join(dir, "interrupts.jsonl"), "utf8")),
    ).toHaveProperty("turnId");
  },
);

cli(
  "signals a rejected Codex resume without sending a question to the writing process",
  async () => {
    const { dir, send } = fixture("codex");
    const bind = vi.fn<ProviderTurn["bind"]>();
    await send("first", { bind });
    const sessionId = bind.mock.calls[0]![0];
    writeFileSync(join(dir, "busy-" + sessionId), "");
    const workspace = { directory: dir, fullAccess: false, readOnly: true };
    await expect(
      send("follow-up", { bind, sessionId, workspace }),
    ).rejects.toBeInstanceOf(SessionUnavailable);
    expect(bind).toHaveBeenCalledTimes(1);
    expect(requests(dir)).toHaveLength(1);
  },
);

cli(
  "never replays an ambiguous turn after a crash and reconnects on the next request",
  async () => {
    const { dir, send } = fixture("codex");
    const bind = vi.fn<ProviderTurn["bind"]>();
    await expect(send("disconnect", { bind })).rejects.toThrow();
    const id = bind.mock.calls[0]![0];
    await send("hello", { sessionId: id });
    const rows = requests(dir);
    expect(rows).toHaveLength(2);
    expect(rows[1]!.pid).not.toBe(rows[0]!.pid);
    expect(rows[1]).toMatchObject({ params: { threadId: id } });
  },
);

cli(
  "checks subscription usage after a terminal 429 without resending the turn",
  async () => {
    const { dir, send } = fixture("codex");
    await expect(send("throttle")).rejects.toMatchObject({
      status: "throttled",
    });
    await expect(send("quota")).rejects.toMatchObject({ status: "limit" });
    expect(requests(dir)).toHaveLength(2);
  },
);

cli.each(["codex", "claude"] as const)(
  "restarts %s for permission changes and resumes after shutdown",
  async (provider) => {
    const { dir, send } = fixture(provider);
    const bind = vi.fn<ProviderTurn["bind"]>();
    await send("first", { bind });
    const sessionId = bind.mock.calls[0]![0];
    const workspace = {
      directory: dir,
      fullAccess: false,
      readableFiles: [join(dir, "attachment")],
    };
    await send("attached", { sessionId, workspace, bind });
    shutdownProviders();
    await send("again", { sessionId, workspace, bind });
    expect(bind.mock.calls).toEqual([[sessionId], [sessionId], [sessionId]]);
    const rows = requests(dir);
    expect(new Set(rows.map((r) => r.pid)).size).toBe(3);
    if (provider === "claude") expect(rows[2]!.args).toContain("--resume");
  },
);

cli(
  "stops one Claude conversation without losing another or crossing schema boundaries",
  async () => {
    const { dir, send } = fixture("claude");
    const bind = vi.fn<ProviderTurn["bind"]>();
    await send("first", { bind });
    const sessionId = bind.mock.calls[0]![0];
    const stop = new AbortController();
    await expect(
      send("hold", {
        signal: stop.signal,
        bind: () => queueMicrotask(() => stop.abort()),
      }),
    ).rejects.toThrow();
    await send("same", { sessionId });
    await send("changed", { sessionId, response: answerFormats.manager });
    const rows = requests(dir);
    expect(rows[0]!.pid).not.toBe(rows[1]!.pid);
    expect(rows[0]!.pid).toBe(rows[2]!.pid);
    expect(rows[2]!.pid).not.toBe(rows[3]!.pid);
  },
);

cli("discards a server that never acknowledged a stopped turn", async () => {
  const { dir, send } = fixture("codex");
  const stop = new AbortController();
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  try {
    const stopped = expect(
      send("missing ack", {
        signal: stop.signal,
        bind: () => queueMicrotask(() => stop.abort()),
      }),
    ).rejects.toThrow();
    // Let the real CLI fixture receive the request before advancing the grace period.
    await vi.waitFor(() => expect(requests(dir)).toHaveLength(1));
    await vi.advanceTimersByTimeAsync(2000);
    await stopped;
  } finally {
    vi.useRealTimers();
  }
  await send("hello");
  const rows = requests(dir);
  expect(rows).toHaveLength(2);
  expect(rows[0]!.pid).not.toBe(rows[1]!.pid);
});

cli(
  "restarts Claude with the same session when switching model, preserving image blocks",
  async () => {
    const { dir, send } = fixture("claude");
    const path = join(dir, "attachment.png");
    writeFileSync(path, "sample");
    const workspace = {
      directory: dir,
      fullAccess: false,
      readableFiles: [path],
    };
    const bind = vi.fn<ProviderTurn["bind"]>();
    await send("first", { workspace, bind });
    const sessionId = bind.mock.calls[0]![0];
    await send("second", {
      sessionId,
      workspace,
      model: { id: "sonnet", effort: "high", fast: false },
      images: [{ path, mediaType: "image/png" }],
    });
    const rows = requests(dir);
    expect(rows[0]!.pid).not.toBe(rows[1]!.pid);
    expect(rows[1]!.args).toContain("--resume");
    expect(rows[1]!.input).toMatchObject({
      session_id: sessionId,
      message: {
        content: [
          { type: "text", text: "second" },
          {
            type: "image",
            source: { media_type: "image/png", data: "c2FtcGxl" },
          },
        ],
      },
    });
  },
);

cli.each(["codex", "claude"] as const)(
  "returns one-time approval decisions to the requesting %s process and keeps the same session",
  async (provider) => {
    const { dir, send } = fixture(provider);
    const bind = vi.fn<ProviderTurn["bind"]>();
    const approve = vi
      .fn<NonNullable<ProviderTurn["approve"]>>()
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(true);
    const workspace = {
      directory: dir,
      fullAccess: true,
      automatic: false,
    };
    const options = { workspace, approve, bind };
    await expect(send("approval probe", options)).resolves.toMatchObject({
      reply: "Operation declined",
    });
    const sessionId = bind.mock.calls[0]![0];
    await expect(
      send("approval probe", { ...options, sessionId }),
    ).resolves.toMatchObject({ reply: "Allowed once" });
    expect(approve).toHaveBeenCalledTimes(2);
    expect(approve).toHaveBeenCalledWith(
      "command",
      expect.stringContaining("node verify.cjs"),
      expect.any(AbortSignal),
    );
    if (provider === "claude") {
      const args = requests(dir)[0]!.args;
      expect(args).toContain("--permission-prompt-tool");
      expect(args).not.toContain("--allowedTools");
      expect(args).not.toContain("--mcp-config");
    } else {
      const first = readFileSync(join(dir, "threads.jsonl"), "utf8").split(
        "\n",
      )[0]!;
      expect(JSON.parse(first)).toMatchObject({
        params: {
          approvalPolicy: "on-request",
          approvalsReviewer: "user",
          sandbox: "danger-full-access",
          config: {},
        },
      });
    }
  },
);

cli.each(["codex", "claude"] as const)(
  "inherits native %s tools in full access, then isolates the same thread after a downgrade",
  async (provider) => {
    const { dir, send } = fixture(provider);
    const bind = vi.fn<ProviderTurn["bind"]>();
    const approve = vi
      .fn<NonNullable<ProviderTurn["approve"]>>()
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(true);
    const workspace = { directory: dir, fullAccess: true, automatic: false };
    const options = { workspace, bind, approve };
    const probe = (overrides: Partial<ProviderTurn> = {}) =>
      send("connector probe", { ...options, ...overrides });

    await expect(probe()).resolves.toMatchObject({
      reply: "Operation declined",
    });
    const sessionId = bind.mock.calls[0]![0];
    await expect(probe({ sessionId })).resolves.toMatchObject({
      reply: "Allowed once",
    });
    expect(approve).toHaveBeenCalledWith(
      "tool",
      expect.stringContaining("studio"),
      expect.any(AbortSignal),
    );
    await expect(
      probe({ sessionId, workspace: { ...workspace, fullAccess: false } }),
    ).resolves.toMatchObject({ reply: "Operation declined" });
    await expect(
      probe({ workspace: { ...workspace, automatic: true } }),
    ).resolves.toMatchObject({ reply: "Operation declined" });
    expect(approve).toHaveBeenCalledTimes(2);

    const calls = requests(dir);
    expect(calls[0]!.pid).not.toBe(calls[2]!.pid);
    const full = calls[0]!.args;
    const restricted = calls[2]!.args;
    if (provider === "claude") {
      expect(full[full.indexOf("--setting-sources") + 1]).toBe("user");
      expect(full).not.toContain("--strict-mcp-config");
      expect(full).not.toContain("--mcp-config");
      expect(full[full.indexOf("--tools") + 1]).toContain("Skill");
      expect(restricted).toContain("--strict-mcp-config");
      expect(restricted).toContain("--disable-slash-commands");
      expect(restricted[restricted.indexOf("--setting-sources") + 1]).toBe("");
    } else {
      for (const flag of ["features.apps=false", "features.plugins=false"]) {
        expect(full).not.toContain(flag);
        expect(restricted).toContain(flag);
      }
      const threads = readFileSync(join(dir, "threads.jsonl"), "utf8")
        .trim()
        .split("\n");
      expect(JSON.parse(threads[0]!)).not.toHaveProperty(
        "params.config.mcp_servers",
      );
      expect(JSON.parse(threads[1]!)).toHaveProperty(
        "params.config.mcp_servers",
        {
          studio: { enabled: false },
          paused: { enabled: false },
        },
      );
      expect(threads.join("")).not.toContain("fixture-command");
    }
  },
);

cli("does not grant requests beyond an automatic Codex workspace", async () => {
  const { dir, send } = fixture("codex");
  const approve = vi.fn<NonNullable<ProviderTurn["approve"]>>();
  await expect(
    send("approval probe", {
      workspace: { directory: dir, automatic: true, fullAccess: false },
      approve,
    }),
  ).resolves.toMatchObject({ reply: "Operation declined" });
  expect(approve).not.toHaveBeenCalled();
  await expect(
    send("approval probe", {
      workspace: { directory: dir, automatic: true, fullAccess: true },
      approve,
    }),
  ).resolves.toMatchObject({ reply: "Allowed once" });
  expect(approve).not.toHaveBeenCalled();
});

cli(
  "restarts Claude and reinstates the sandbox after a downgrade",
  async () => {
    const { dir, send } = fixture("claude");
    const bind = vi.fn<ProviderTurn["bind"]>();
    await send("first", {
      workspace: { directory: dir, fullAccess: true, automatic: true },
      bind,
    });
    await send("second", {
      sessionId: bind.mock.calls[0]![0],
      workspace: { directory: dir, fullAccess: false, automatic: true },
    });
    const calls = requests(dir);
    const full = calls[0]!.args;
    const limited = calls[1]!.args;
    expect(calls[0]!.pid).not.toBe(calls[1]!.pid);
    expect(full[full.indexOf("--permission-mode") + 1]).toBe("dontAsk");
    expect(
      full.slice(
        full.indexOf("--allowedTools") + 1,
        full.indexOf("--json-schema"),
      ),
    ).toEqual(["Bash"]);
    expect(full).not.toContain("--permission-prompt-tool");
    expect(full).not.toContain("--mcp-config");
    expect(JSON.parse(full[full.indexOf("--settings") + 1]!)).toMatchObject({
      sandbox: { enabled: false },
    });
    expect(limited).not.toContain("--mcp-config");
    expect(
      JSON.parse(limited[limited.indexOf("--settings") + 1]!),
    ).toMatchObject({ sandbox: { enabled: true, failIfUnavailable: true } });
  },
);
