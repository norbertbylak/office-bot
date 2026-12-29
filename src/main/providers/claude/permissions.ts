import { dirname } from "node:path";
import {
  usesProviderTools,
  type RunWorkspace,
} from "../../workspace/agent-workspace";

export function claudePermissions(
  workspace: RunWorkspace,
  tempDirectory: string,
  searchPath?: string,
) {
  // Scope attachment reads to the copies selected for this conversation.
  const shared = workspace.sharedDirectory ? [workspace.sharedDirectory] : [];
  const files = workspace.readableFiles ?? [];
  const metadata = !workspace.fullAccess && workspace.worktree?.gitDirectory;
  // The macOS /usr/bin/git shim needs xcode-select outside the sandbox.
  // Allow the Git executable directly without exposing the developer tree.
  const gitBins =
    metadata && process.platform === "darwin"
      ? [
          "/Library/Developer/CommandLineTools/usr/bin",
          "/Applications/Xcode.app/Contents/Developer/usr/bin",
        ]
      : [];
  const readPaths = metadata ? [...files, metadata] : files;
  const readOnly = workspace.readOnly || workspace.consultation;
  const inherit = usesProviderTools(workspace);
  const tools = ["Bash"];
  if (files.length) tools.push("Read");
  if (inherit) tools.push("Skill");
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
            ...readPaths,
            ...(readOnly ? [workspace.directory, ...shared] : []),
          ],
          allowRead: [
            workspace.directory,
            ...shared,
            ...readPaths,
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
            ...gitBins.map((bin) => bin + "/git"),
          ],
        },
  };
  const readRules = files.map(
    (file) => "Read(//" + file.replaceAll("\\", "/").replace(/^\//, "") + ")",
  );
  return [
    "--settings",
    JSON.stringify({
      sandbox,
      ...(metadata && {
        env: {
          GIT_CONFIG_GLOBAL: "/dev/null",
          GIT_CONFIG_NOSYSTEM: "1",
          GIT_ATTR_NOSYSTEM: "1",
          ...(gitBins.length && searchPath
            ? { PATH: [...gitBins, searchPath].join(":") }
            : {}),
        },
      }),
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
    ...(!workspace.desktop && inherit
      ? ["--disallowedTools", "mcp__office_desktop__*"]
      : []),
    "--tools",
    ...(workspace.consultation && !workspace.readOnly
      ? [""]
      : [
          tools.join(","),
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
