import { execFileSync } from "node:child_process";
import {
  appendFileSync,
  existsSync,
  readFileSync,
  realpathSync,
  unlinkSync,
} from "node:fs";
import { randomUUID } from "node:crypto";
import { basename, dirname, join, sep } from "node:path";
import { setTimeout } from "node:timers";
import process, { argv, stdin, stdout } from "node:process";
import { createInterface } from "node:readline";
import { setTimeout as delay } from "node:timers/promises";

const args = argv.slice(2);
const codex = basename(argv[1]) === "codex";
const send = (frame) => stdout.write(JSON.stringify(frame) + "\n");
const reply = {
  reply: "Session reply",
  memories: [],
  tickets: [],
  approvalTitle: null,
  tool: null,
};
if (
  process.env.OPENAI_API_KEY ||
  process.env.ANTHROPIC_API_KEY ||
  process.env.ANTHROPIC_AUTH_TOKEN ||
  process.env.CLAUDE_CODE_USE_BEDROCK
)
  process.exit(83);
const accountFile = join(dirname(argv[1]), "account.json");
if (args.includes("status")) {
  if (codex) stdout.write("Logged in using ChatGPT\n");
  else
    send({
      loggedIn: true,
      authMethod: "claude.ai",
      apiProvider: "firstParty",
      subscriptionType: "pro",
      ...(existsSync(accountFile) &&
        JSON.parse(readFileSync(accountFile, "utf8"))),
    });
} else if (args.includes("--version")) {
  stdout.write("1.0.0\n");
} else if (codex) {
  const script = join(dirname(argv[1]), "replies.json");
  const replies = existsSync(script)
    ? JSON.parse(readFileSync(script, "utf8"))
    : null;
  const directories = new Map();
  const requests = new Map();
  const interrupted = new Set();
  const attempts = new Map();
  const approvals = new Map();
  let usedPercent = 7;
  for await (const line of createInterface({ input: stdin })) {
    const { id, method, params, result } = JSON.parse(line);
    if (approvals.has(id)) {
      approvals.get(id)(result?.decision ?? result?.action);
      approvals.delete(id);
      continue;
    }
    if (!id) continue;
    if (method === "config/read") {
      send({
        id,
        result: {
          config: {
            mcp_servers: {
              studio: { enabled: true, command: "fixture-command" },
              paused: { enabled: false },
            },
          },
        },
      });
    } else if (method === "model/list") {
      const data = ["Standard", "Compact"].map((size, index) => ({
        model: "fixture-" + size.toLowerCase(),
        displayName: "GPT · " + size,
        isDefault: index === 0,
        defaultReasoningEffort: "medium",
        supportedReasoningEfforts: ["low", "medium", "high"].map(
          (reasoningEffort) => ({ reasoningEffort }),
        ),
        additionalSpeedTiers: ["fast"],
      }));
      send({ id, result: { data, nextCursor: null } });
    } else if (method === "account/rateLimits/read") {
      send({
        id,
        result: {
          rateLimits: { primary: { windowDurationMins: 10080, usedPercent } },
        },
      });
    } else if (method === "turn/interrupt") {
      interrupted.add(params.turnId);
      if (!replies)
        appendFileSync("interrupts.jsonl", JSON.stringify(params) + "\n");
      send({ id, result: {} });
    } else if (method === "thread/start" || method === "thread/resume") {
      if (method === "thread/resume" && existsSync("busy-" + params.threadId)) {
        send({
          id,
          error: {
            code: -32600,
            message:
              "thread " + params.threadId + " already has an active writer",
          },
        });
        continue;
      }
      if (
        method === "thread/resume" &&
        existsSync("missing-" + params.threadId)
      ) {
        send({
          id,
          error: { code: -32600, message: "no rollout found for thread" },
        });
        continue;
      }
      const threadId = params.threadId ?? randomUUID();
      directories.set(threadId, params.cwd);
      if (!replies)
        appendFileSync(
          "threads.jsonl",
          JSON.stringify({ method, threadId, pid: process.pid, params }) + "\n",
        );
      send({
        id,
        result: {
          thread: { id: threadId },
          activePermissionProfile: { id: "office" },
          approvalPolicy: params.approvalPolicy,
          sandbox:
            params.sandbox === "danger-full-access"
              ? { type: "dangerFullAccess" }
              : undefined,
        },
      });
    } else if (method === "threadSection/list") {
      send({ id, result: { data: [{ id: "office", name: "OfficeBot" }] } });
    } else if (method === "thread/section/move") {
      if (!replies)
        appendFileSync("moves.jsonl", JSON.stringify(params) + "\n");
      send({ id, result: {} });
    } else if (method === "turn/start") {
      if (!replies)
        appendFileSync(
          "requests.jsonl",
          JSON.stringify({ method, params, args, pid: process.pid }) + "\n",
        );
      const { threadId } = params;
      const prompt = params.input[0].text;
      if (prompt === "missing ack") continue;
      if (prompt === "disconnect") process.exit(1);
      const turnId = randomUUID();
      if (prompt === "delayed ack") await delay(350);
      // An item can start before the RPC acknowledgement. Other turns can
      // interleave events on the same connection.
      const readItem = {
        id: "read",
        type: "commandExecution",
        commandActions: [{ type: "read", name: "README.md" }],
      };
      send({
        method: "item/started",
        params: { threadId, turnId, item: readItem },
      });
      send({ id, result: { turn: { id: turnId } } });
      send({
        method: "item/completed",
        params: {
          threadId,
          turnId: "another-turn",
          item: {
            type: "agentMessage",
            phase: "commentary",
            text: "private fixture data",
          },
        },
      });
      const emitItem = (item) =>
        send({ method: "item/completed", params: { threadId, turnId, item } });
      emitItem(readItem);
      if (prompt === "compact probe") {
        const tokenUsage = {
          total: { totalTokens: 200 },
          last: { inputTokens: 100, cachedInputTokens: 70, outputTokens: 12 },
        };
        for (const turn of ["other", turnId, turnId])
          send({
            method: "thread/tokenUsage/updated",
            params: { threadId, turnId: turn, tokenUsage },
          });
        emitItem({ type: "contextCompaction" });
      }
      const input = replies && JSON.parse(prompt.split("\n").at(-1));
      const summary = replies?.[input?.user]?.summary;
      emitItem({
        type: "reasoning",
        summary: [summary ?? "Checked the project instructions."],
        content: ["private fixture data"],
      });
      if (prompt === "hold" || prompt === "delayed ack") continue;
      if (prompt.includes("throttle") || prompt.includes("quota")) {
        usedPercent = prompt.includes("quota") ? 100 : 7;
        const error = { message: "HTTP 429" };
        send({
          method: "turn/completed",
          params: { threadId, turn: { id: turnId, status: "failed", error } },
        });
        continue;
      }
      send({
        method: "account/rateLimits/updated",
        params: {
          rateLimits: { primary: { usedPercent, windowDurationMins: 10080 } },
        },
      });
      const context =
        input?.toolResults || (input && !input.cli)
          ? { ...requests.get(threadId), ...input }
          : input;
      if (input?.user !== undefined) requests.set(threadId, context);
      const key = context?.work?.result
        ? "report " + context.user
        : context?.user;
      const handoffs =
        context?.work?.details?.[0]?.activity?.filter(
          (entry) => entry.kind === "handoff",
        ).length ?? 0;
      const scripted = globalThis.structuredClone(
        replies?.[handoffs ? "handoff " + handoffs + " " + key : key],
      );
      if (scripted?.hold) continue;
      for (const name of scripted?.reads ?? []) {
        emitItem({
          ...readItem,
          id: randomUUID(),
          commandActions: [{ type: "read", name }],
        });
      }
      const attempt = (attempts.get(key) ?? 0) + 1;
      attempts.set(key, attempt);
      // A resumed session can retain the previous request's retry in context.
      // Only a retry of this input can recover its simulated network failure.
      if (scripted?.networkFailure && !input?.retry) {
        if (scripted.fileChanged)
          emitItem({ id: "changed", type: "fileChange" });
        const error = { message: "ECONNRESET" };
        send({
          method: "turn/completed",
          params: { threadId, turn: { id: turnId, status: "failed", error } },
        });
        continue;
      }
      if (scripted?.failFirst && attempt === 1) {
        const error = { message: "HTTP 429" };
        send({
          method: "turn/completed",
          params: { threadId, turn: { id: turnId, status: "failed", error } },
        });
        continue;
      }
      if (scripted?.pauseOnSecond && attempt === 2) {
        const cwd = realpathSync(directories.get(threadId));
        if (!cwd.startsWith(realpathSync(dirname(argv[1])) + sep))
          throw new Error("Expected an isolated desktop fixture");
        const git = (...args) =>
          execFileSync(
            "git",
            [
              "-c",
              "user.name=Desktop",
              "-c",
              "user.email=test@example.invalid",
              "-c",
              "commit.gpgsign=false",
              "-c",
              "core.hooksPath=/dev/null",
              ...args,
            ],
            { cwd, stdio: "ignore" },
          );
        git("init", "-q");
        appendFileSync(join(cwd, "parallel.md"), "Unrelated work.\n");
        git("add", "--", "parallel.md");
        git("commit", "-qm", "docs: parallel");
        appendFileSync(
          join(cwd, "release.md"),
          "Preview channel verified.\nReady.\n",
        );
        git("add", "--", "release.md");
        git("commit", "-qm", "docs: release");
        appendFileSync(join(dirname(argv[1]), "ready-to-pause"), "ready");
        continue;
      }
      if (
        scripted?.resume &&
        context?.work?.recovery?.changedFiles?.includes("release.md")
      ) {
        scripted.answer = scripted.resume;
      }
      if (scripted?.reportFolder) {
        scripted.answer.reply =
          "Working in " + basename(directories.get(threadId));
      }
      const tool = scripted?.answer?.tool;
      if (tool?.name === "ask_agent") {
        const recipient = context.work.roster.find(
          (agent) => agent.name === tool.agentId,
        );
        if (recipient) tool.agentId = recipient.id;
      }
      if (scripted?.answer?.handoffTo && scripted.answer.handoffTo !== "me") {
        scripted.answer.handoffTo = context.work.roster.find(
          (agent) => agent.name === scripted.answer.handoffTo,
        ).id;
      }
      const changes = scripted?.answer?.tool?.changes;
      const tickets = Array.isArray(changes)
        ? changes
        : scripted?.answer?.tickets;
      for (const ticket of tickets ?? []) {
        const owner = context.work.roster.find(
          (agent) => agent.name === ticket.agentId,
        );
        if (owner) ticket.agentId = owner.id;
      }
      const answered = context?.work?.details?.some((ticket) =>
        ticket.questions?.some((question) => question.reply),
      );
      const itemId = randomUUID();
      const finish = () => {
        if (interrupted.has(turnId)) return;
        const result = { ...reply };
        if (prompt.startsWith("echo ")) result.reply = prompt;

        emitItem({
          type: "agentMessage",
          phase: "final_answer",
          id: itemId,
          text: JSON.stringify({
            ...(params.outputSchema.properties.workflow && { workflow: null }),
            ...(params.outputSchema.properties.tool && { tool: null }),
            ...((context?.toolResults?.length && scripted?.afterTool) ||
              (answered && scripted?.afterReply) ||
              scripted?.answer ||
              result),
          }),
        });
        send({
          method: "turn/completed",
          params: { threadId, turn: { id: turnId, status: "completed" } },
        });
      };
      const mcp =
        prompt === "connector probe" || context?.user === "Connector test";
      if (
        mcp ||
        prompt === "approval probe" ||
        context?.user === "Approval test"
      ) {
        const requestId = randomUUID();
        approvals.set(requestId, (decision) => {
          reply.reply =
            decision === "accept" ? "Allowed once" : "Operation declined";
          finish();
          reply.reply = "Session reply";
        });
        send(
          mcp
            ? {
                method: "mcpServer/elicitation/request",
                id: requestId,
                params: {
                  threadId,
                  turnId,
                  serverName: "studio",
                  message: "Read a design frame",
                  _meta: { codex_approval_kind: "mcp_tool_call" },
                },
              }
            : {
                method: "item/commandExecution/requestApproval",
                id: requestId,
                params: {
                  threadId,
                  turnId,
                  command: "node verify.cjs",
                  reason: "Run the desktop test",
                },
              },
        );
      } else if (scripted?.fragments) {
        send({
          method: "item/started",
          params: {
            threadId,
            turnId,
            item: {
              type: "agentMessage",
              id: itemId,
              phase: "final_answer",
              text: "",
            },
          },
        });
        const delta = (text) => {
          if (!interrupted.has(turnId))
            send({
              method: "item/agentMessage/delta",
              params: { threadId, turnId, itemId, delta: text },
            });
        };
        delta('{"reply":');
        // A slow first render must not skip the intermediate states under test.
        const next = join(dirname(argv[1]), "next-fragment");
        const stream = async () => {
          for (const [index, part] of scripted.fragments.entries()) {
            if (index > 0) {
              while (!existsSync(next)) {
                if (interrupted.has(turnId)) return;
                await delay(50);
              }
              unlinkSync(next);
            }
            delta((index === 0 ? '"' : "") + JSON.stringify(part).slice(1, -1));
          }
          const rest = Object.entries(scripted.answer).filter(
            ([key]) => key !== "reply",
          );
          delta('",' + JSON.stringify(Object.fromEntries(rest)).slice(1));
          finish();
        };
        void stream();
      } else if (scripted?.waitFor) {
        // Keep reading stdin so a stop can interrupt the pending reply.
        const signal = join(dirname(argv[1]), scripted.waitFor);
        const resume = () => {
          if (interrupted.has(turnId)) return;
          if (existsSync(signal)) finish();
          else setTimeout(resume, 50);
        };
        resume();
      } else if (prompt.includes("UI demo")) setTimeout(finish, 2000);
      else finish();
    } else send({ id, result: {} });
  }
} else if (args.includes("--no-session-persistence")) {
  for await (const line of createInterface({ input: stdin })) {
    const { request_id, request } = JSON.parse(line);
    const response =
      request.subtype === "initialize"
        ? { models: [{ value: "default", displayName: "Claude Sonnet" }] }
        : {
            rate_limits: {
              five_hour: { utilization: 17 },
              seven_day: { utilization: 44 },
            },
          };
    send({ type: "control_response", response: { request_id, response } });
  }
} else if (args.includes("--session-id") || args.includes("--resume")) {
  const sessionId =
    args[
      args.indexOf(args.includes("--resume") ? "--resume" : "--session-id") + 1
    ];
  for await (const line of createInterface({ input: stdin })) {
    const input = JSON.parse(line);
    if (input.type === "control_response") {
      const response = input.response;
      if (response.request_id !== "approval-1") process.exit(3);
      const accepted =
        response.response.behavior === "allow" &&
        (response.response.updatedInput?.command === "node verify.cjs" ||
          response.response.updatedInput?.frame === "mockup");
      send({
        type: "result",
        subtype: "success",
        session_id: sessionId,
        structured_output: {
          ...reply,
          workflow: null,
          reply: accepted ? "Allowed once" : "Operation declined",
        },
      });
      continue;
    }
    if (input.type !== "user" || input.session_id !== sessionId)
      process.exit(2);
    appendFileSync(
      "requests.jsonl",
      JSON.stringify({ args, pid: process.pid, input }) + "\n",
    );
    send({ type: "system", subtype: "init", session_id: sessionId });
    if (input.message.content[0].text === "compact probe") {
      const usage = {
        input_tokens: 20,
        cache_creation_input_tokens: 10,
        cache_read_input_tokens: 70,
        output_tokens: 12,
      };
      for (const name of ["Read", "Edit"])
        send({
          type: "assistant",
          session_id: sessionId,
          message: {
            id: "same-step",
            usage,
            content: [{ type: "tool_use", name }],
          },
        });
      send({
        type: "system",
        subtype: "compact_boundary",
        session_id: sessionId,
      });
    }
    send({
      type: "assistant",
      session_id: sessionId,
      message: {
        content: [
          { type: "thinking", thinking: "private fixture data" },
          { type: "tool_use", name: "Bash" },
        ],
      },
    });
    const mcp = input.message.content[0].text === "connector probe";
    if (mcp || input.message.content[0].text === "approval probe") {
      send({
        type: "control_request",
        request_id: "approval-1",
        request: {
          subtype: "can_use_tool",
          tool_name: mcp ? "mcp__studio__read_frame" : "Bash",
          input: mcp ? { frame: "mockup" } : { command: "node verify.cjs" },
        },
      });
      continue;
    }
    if (input.message.content[0].text === "hold") continue;
    const schema = JSON.parse(args[args.indexOf("--json-schema") + 1]);
    if (schema.properties.workflow) reply.workflow = null;
    send({
      type: "result",
      subtype: "success",
      session_id: sessionId,
      structured_output: reply,
    });
  }
}
