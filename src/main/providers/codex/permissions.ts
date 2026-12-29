import { realpathSync } from "node:fs";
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

export function codexPermissions(workspace: RunWorkspace, executable?: string) {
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
  const metadata = workspace.worktree?.gitDirectory;
  if (metadata) {
    // An inaccessible ~/.gitconfig makes even a local diff fail.
    args.push(
      "-c",
      'shell_environment_policy.set.GIT_CONFIG_GLOBAL="/dev/null"',
      "-c",
      'shell_environment_policy.set.GIT_CONFIG_NOSYSTEM="1"',
    );
  }
  const files = [
    '":minimal"="read"',
    // On Linux, bubblewrap re-executes Codex inside the sandbox. A standalone
    // installation may live outside :minimal. Expose only its resolved binary.
    ...(process.platform === "linux" && executable
      ? [JSON.stringify(realpathSync(executable)) + '="read"']
      : []),
    ...directories.map((path) => JSON.stringify(path) + permission),
    ...(metadata ? [JSON.stringify(metadata) + '="read"'] : []),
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
