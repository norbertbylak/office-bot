import { usesProviderTools } from "../../workspace/agent-workspace";
import type { ProviderTurn } from "../contract";
import { fields } from "../cli/provider-process";

export async function answerApproval(
  request: Record<string, unknown>,
  { workspace, approve }: ProviderTurn,
  signal: AbortSignal,
) {
  const input = fields(request.input);
  const tool = request.tool_name;
  const known =
    typeof tool === "string" &&
    (tool === "Bash" ||
      (tool === "Read" && workspace.readableFiles?.length) ||
      (tool.startsWith("mcp__office_desktop__")
        ? Boolean(workspace.desktop)
        : usesProviderTools(workspace) &&
          (tool === "Skill" || /^mcp__.+__.+$/.test(tool))));
  const allowed =
    request.subtype === "can_use_tool" &&
    known &&
    !signal.aborted &&
    !input.run_in_background &&
    (workspace.fullAccess || !input.dangerouslyDisableSandbox) &&
    !workspace.readOnly &&
    !workspace.consultation &&
    workspace.automatic === false &&
    (await approve?.(
      tool === "Bash" ? "command" : "tool",
      tool + "\n" + JSON.stringify(input, null, 2),
      signal,
    ).catch(() => false));
  return allowed
    ? { behavior: "allow", updatedInput: input }
    : { behavior: "deny", message: "Permission denied" };
}
