import type { RunWorkspace } from "../../workspace/agent-workspace";

export function approvalPolicy(workspace: RunWorkspace) {
  if (
    workspace.automatic !== false ||
    workspace.readOnly ||
    workspace.consultation
  )
    return "never";
  return "on-request";
}

export function codexPermissions(workspace: RunWorkspace) {
  const args = [
    "--strict-config",
    "-c",
    "approval_policy=" + JSON.stringify(approvalPolicy(workspace)),
  ];
  if (workspace.fullAccess)
    return [...args, "-c", 'sandbox_mode="danger-full-access"'];
  const directories = [workspace.directory];
  if (workspace.sharedDirectory) directories.push(workspace.sharedDirectory);
  const permission =
    workspace.readOnly || workspace.consultation ? '="read"' : '="write"';
  const files = [
    '":minimal"="read"',
    ...directories.map((path) => JSON.stringify(path) + permission),
    ...(workspace.readableFiles ?? []).map(
      (path) => JSON.stringify(path) + '="read"',
    ),
  ];
  return [
    ...args,
    // Codex otherwise tries to load AGENTS.md from inaccessible parent directories.
    "-c",
    "project_root_markers=[]",
    "-c",
    'default_permissions="office"',
    "-c",
    "permissions.office.filesystem={" + files.join(",") + "}",
  ];
}
