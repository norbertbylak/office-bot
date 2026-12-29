import { usesProviderTools } from "../../workspace/agent-workspace";
import { randomUUID } from "node:crypto";
import { mkdtempSync, realpathSync } from "node:fs";
import { readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { SessionInput } from "../cli/session-input";
import { RuntimePool } from "../cli/runtime-pool";
import { cliEnvironment } from "../cli/local-cli";
import { openStream } from "../cli/provider-process";
import type { ProviderTurn } from "../contract";
import { claudePermissions } from "./permissions";
import { readClaudeResult } from "./events";

async function imageBlocksFor(turn: ProviderTurn) {
  const imageBlocks = [];
  for (const image of turn.images ?? []) {
    // Larger files remain accessible through the read-only local copy.
    if ((await stat(image.path)).size <= 5 * 1024 * 1024)
      imageBlocks.push({
        type: "image",
        source: {
          type: "base64",
          media_type: image.mediaType,
          data: await readFile(image.path, "base64"),
        },
      });
  }
  return imageBlocks;
}

function launch(
  file: string,
  turn: ProviderTurn,
  sessionId: string,
  policy: string,
) {
  const { workspace, model } = turn;
  const root = realpathSync(process.platform === "darwin" ? "/tmp" : tmpdir());
  const directory = mkdtempSync(join(root, "office-"));
  const cleanup = () =>
    rm(directory, { recursive: true, force: true }).catch(() => {
      console.warn("Could not remove Claude temporary workspace");
    });
  try {
    const stream = openStream(
      file,
      [
        "--setting-sources",
        ...(usesProviderTools(workspace)
          ? ["user"]
          : ["", "--strict-mcp-config", "--disable-slash-commands"]),
        "-p",
        "--verbose",
        "--input-format",
        "stream-json",
        "--output-format",
        "stream-json",
        "--include-partial-messages",
        turn.sessionId ? "--resume" : "--session-id",
        sessionId,
        ...(model && model.id !== "default" ? ["--model", model.id] : []),
        ...(model?.effort ? ["--effort", model.effort] : []),
        ...claudePermissions(workspace, directory, cliEnvironment(file).PATH),
        "--json-schema",
        JSON.stringify(turn.response.schema),
      ],
      workspace.directory,
      undefined,
      {
        CLAUDE_CODE_SUBPROCESS_ENV_SCRUB: "1",
        TMPDIR: directory,
        CLAUDE_CODE_TMPDIR: directory,
      },
    );
    void stream.closed.then(cleanup);
    return {
      ...stream,
      policy,
      busy: false,
      attached: false,
      input: new SessionInput(),
    };
  } catch (error) {
    void cleanup();
    throw error;
  }
}

// A Claude stream has one conversation and one fixed schema and permissions
// policy. Never feed messages from different threads into the same stdin.
const claudeSessions = new RuntimePool<ReturnType<typeof launch>>(10 * 60_000);

export function shutdownClaude() {
  claudeSessions.shutdown();
}

export async function claudeSession(
  file: string,
  turn: ProviderTurn,
  identity: string,
) {
  const { signal, workspace, model } = turn;
  const sessionId = turn.sessionId ?? randomUUID();
  signal.throwIfAborted();
  const policy = JSON.stringify([
    file,
    identity,
    workspace,
    model,
    turn.response.schema,
  ]);
  const existing = claudeSessions.current(sessionId);
  if (existing?.busy) throw new Error("Claude conversation already active");
  if (existing && existing.policy !== policy) claudeSessions.remove(sessionId);
  return claudeSessions.use(
    sessionId,
    () => launch(file, turn, sessionId, policy),
    async (stream) => {
      stream.busy = true;
      const discard = () => claudeSessions.remove(sessionId, stream);
      signal.addEventListener("abort", discard, { once: true });
      try {
        const message = stream.input.prepare(turn);
        const images = await imageBlocksFor(message);
        signal.throwIfAborted();
        turn.onInput?.(Buffer.byteLength(message.prompt));
        stream.write({
          type: "user",
          session_id: sessionId,
          parent_tool_use_id: null,
          message: {
            role: "user",
            content: [{ type: "text", text: message.prompt }, ...images],
          },
        });
        const result = await readClaudeResult(
          stream.next,
          sessionId,
          turn,
          stream.attached,
          stream.write,
          () => stream.input.reset(),
        );
        stream.attached = true;
        return turn.response.parse(result);
      } catch (error) {
        discard();
        throw error;
      } finally {
        stream.busy = false;
        signal.removeEventListener("abort", discard);
      }
    },
  );
}
