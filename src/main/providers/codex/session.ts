import { usesProviderTools } from "../../workspace/agent-workspace";
import { approvalPolicy } from "./permissions";
import { answerApproval } from "./approvals";
import type { ProviderTurn } from "../contract";
import { fields } from "../cli/provider-process";
import { readTurn } from "./events";
import { UnresponsiveServer, type codexRpc } from "./rpc";

type Rpc = ReturnType<typeof codexRpc>;

export async function attachThread({ request }: Rpc, turn: ProviderTurn) {
  const { workspace, model } = turn;
  // External tools can reach beyond the folder sandbox. Restrict only these sessions.
  const config: Record<string, unknown> = {};
  if (!usesProviderTools(workspace)) {
    const settings = await request("config/read", { cwd: workspace.directory });
    turn.signal.throwIfAborted();
    const servers = Object.keys(fields(fields(settings.config).mcp_servers));
    config.mcp_servers = Object.fromEntries(
      servers.map((name) => [name, { enabled: false }]),
    );
  }
  const options = {
    config,
    cwd: workspace.directory,
    ...(workspace.fullAccess
      ? { sandbox: "danger-full-access" }
      : { permissions: "office" }),
    approvalPolicy: approvalPolicy(workspace),
    approvalsReviewer: "user",
    modelProvider: "openai",
    model: model?.id,
  };
  const ephemeral = !turn.sessionId && workspace.consultation === true;
  const opened = turn.sessionId
    ? await request("thread/resume", {
        ...options,
        threadId: turn.sessionId,
        excludeTurns: true,
      })
    : await request("thread/start", { ...options, ephemeral });
  const threadId = fields(opened.thread).id;
  if (
    typeof threadId !== "string" ||
    !threadId ||
    (workspace.fullAccess
      ? fields(opened.sandbox).type !== "dangerFullAccess"
      : fields(opened.activePermissionProfile).id !== "office") ||
    (opened.approvalPolicy !== undefined &&
      opened.approvalPolicy !== options.approvalPolicy) ||
    (turn.sessionId && threadId !== turn.sessionId)
  )
    throw new Error("Unexpected Codex thread");
  return { id: threadId, ephemeral };
}

export async function runTurn(rpc: Rpc, turn: ProviderTurn, threadId: string) {
  const { prompt, model, signal } = turn;
  signal.throwIfAborted();
  const subscription = rpc.subscribe(threadId, signal);
  try {
    // Stop can precede the acknowledgement. Keep the subscription until we
    // know which native turn to interrupt. Never replay an ambiguous start.
    turn.onInput?.(Buffer.byteLength(prompt));
    const started = await rpc.request(
      "turn/start",
      {
        threadId,
        input: [
          { type: "text", text: prompt, text_elements: [] },
          ...(turn.images ?? []).map(({ path }) => ({
            type: "localImage",
            path,
          })),
        ],
        model: model?.id,
        effort: model?.effort || undefined,
        serviceTier: model?.fast ? "fast" : null,
        outputSchema: turn.response.schema,
        summary: "auto",
      },
      30_000,
      signal,
    );
    const turnId = fields(started.turn).id;
    if (typeof turnId !== "string")
      throw new UnresponsiveServer("Missing turn/start acknowledgement");
    try {
      return await readTurn({
        threadId,
        turnId,
        receive: async () => {
          const event = await subscription.receive();
          if (event.id !== undefined) {
            const params = fields(event.params);
            if (params.turnId !== turnId)
              subscription.respond(event.id, undefined);
            else
              subscription.handle(event, (signal) =>
                answerApproval(event, turn, signal),
              );
          }
          return event;
        },
        activity: turn.activity,
        progress: turn.progress,
        onReply: turn.onReply,
        onTokens: turn.onTokens,
      });
    } catch (error) {
      if (signal.aborted) {
        try {
          await rpc.request("turn/interrupt", { threadId, turnId }, 3000);
        } catch {
          throw new UnresponsiveServer(
            "Codex did not confirm the interruption",
          );
        }
      }
      throw error;
    }
  } finally {
    await subscription.dispose();
  }
}
