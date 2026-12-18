import { dirname } from "node:path";
import type { RunWorkspace } from "../../workspace/agent-workspace";

export function claudePermissions(
  workspace: RunWorkspace,
  tempDirectory: string,
) {
  // Scope attachment reads to the copies selected for this conversation.
  const shared = workspace.sharedDirectory ? [workspace.sharedDirectory] : [];
  const readOnly = workspace.readOnly || workspace.consultation;
  const interactive = workspace.automatic === false && !readOnly;
  const sandbox = {
    enabled: !workspace.fullAccess,
    autoAllowBashIfSandboxed: !interactive,
    failIfUnavailable: true,
    allowUnsandboxedCommands: false,
    excludedCommands: [],
    filesystem: workspace.fullAccess
      ? undefined
      : {
          denyRead: ["/"],
          allowWrite: [tempDirectory, ...(readOnly ? [] : shared)],
          denyWrite: [
            ...(workspace.readableFiles ?? []),
            ...(readOnly ? [workspace.directory, ...shared] : []),
          ],
          allowRead: [
            workspace.directory,
            ...shared,
            ...(workspace.readableFiles ?? []),
            tempDirectory,
            "/dev/fd",
            "/bin",
            "/sbin",
            "/usr/bin",
            "/usr/lib",
            "/usr/libexec",
            "/lib",
            "/lib64",
            "/System/Library",
            "/dev/null",
            "/dev/urandom",
            "/dev/random",
            "/opt/homebrew/bin",
            "/opt/homebrew/Cellar",
          ],
        },
  };
  const files = workspace.readableFiles ?? [];
  const readRules = files.map(
    (file) => "Read(//" + file.replaceAll("\\", "/").replace(/^\//, "") + ")",
  );
  return [
    "--settings",
    JSON.stringify({
      sandbox,
      disableAllHooks: true,
      permissions: {
        allow: readRules,
        additionalDirectories: files.map((file) => dirname(file)),
        blockReadsOutsideWorkingDirectories: !workspace.fullAccess,
      },
    }),
    "--permission-mode",
    interactive ? "default" : "dontAsk",
    ...(interactive ? ["--permission-prompt-tool", "stdio"] : []),
    ...(workspace.desktop
      ? [
          "--mcp-config",
          JSON.stringify({ mcpServers: { office_desktop: workspace.desktop } }),
        ]
      : []),
    "--tools",
    ...(workspace.consultation && !workspace.readOnly
      ? [""]
      : [
          files.length ? "Bash,Read" : "Bash",
          ...(interactive
            ? []
            : [
                "--allowedTools",
                "Bash",
                ...(workspace.desktop ? ["mcp__office_desktop__*"] : []),
              ]),
        ]),
  ];
}
