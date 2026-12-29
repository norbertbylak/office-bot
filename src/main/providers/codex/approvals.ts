import { usesProviderTools } from "../../workspace/agent-workspace";
import type { OperationKind } from "#shared/workspace/locations";
import { fields } from "../cli/provider-process";
import type { ProviderTurn } from "../contract";

type Frame = Record<string, unknown>;

function details(params: Frame, ...values: unknown[]) {
  return [...values, params.reason]
    .filter((value) => typeof value === "string" && value.trim())
    .join("\n");
}

// Only a known request on this live turn can receive a one-time decision.
// Never auto-escalate an isolated process beyond its assigned directories.
export async function answerApproval(
  event: Frame,
  turn: ProviderTurn,
  signal: AbortSignal,
) {
  const params = fields(event.params);
  const { workspace, approve } = turn;
  const ask = async (operation: OperationKind, detail: string) => {
    if (
      !detail ||
      workspace.readOnly ||
      workspace.consultation ||
      signal.aborted
    )
      return false;
    if (workspace.automatic)
      return (
        workspace.fullAccess || (operation === "tool" && !!workspace.desktop)
      );
    if (!approve || workspace.automatic !== false) return false;
    return approve(operation, detail, signal).catch(() => false);
  };
  switch (event.method) {
    case "item/commandExecution/requestApproval":
      return {
        decision: (await ask(
          "command",
          details(params, params.command, params.cwd),
        ))
          ? "accept"
          : "decline",
      };
    case "item/fileChange/requestApproval":
      return {
        decision: (await ask(
          "file",
          details(params, params.grantRoot, params.cwd),
        ))
          ? "accept"
          : "decline",
      };
    case "item/permissions/requestApproval": {
      const requested = fields(params.permissions);
      const accepted = await ask(
        "permissions",
        details(params, JSON.stringify(requested, null, 2)),
      );
      return { permissions: accepted ? requested : {}, scope: "turn" };
    }
    case "mcpServer/elicitation/request": {
      const approval =
        fields(params._meta).codex_approval_kind === "mcp_tool_call";
      const server = params.serverName;
      const permitted =
        server === "office_desktop"
          ? Boolean(workspace.desktop)
          : usesProviderTools(workspace) && workspace.automatic === false;
      const accepted =
        approval &&
        permitted &&
        typeof server === "string" &&
        Boolean(server.trim()) &&
        typeof params.message === "string" &&
        Boolean(params.message.trim()) &&
        (await ask("tool", details(params, server, params.message)));
      return {
        action: accepted ? "accept" : "decline",
        content: null,
        _meta: null,
      };
    }
    default:
      return undefined;
  }
}
