import { app, shell, systemPreferences } from "electron";
import { existsSync } from "node:fs";
import { join } from "node:path";
import type { DesktopStatus } from "#shared/workspace/execution";
import type { ComputerServer } from "./agent-workspace";

function driverPath() {
  const root = app.isPackaged
    ? process.resourcesPath
    : join(app.getAppPath(), ".cache");
  return join(root, "computer-use", "cua-driver");
}

function status(): DesktopStatus {
  if (process.platform !== "darwin" || !existsSync(driverPath()))
    return "unavailable";
  if (!systemPreferences.isTrustedAccessibilityClient(false))
    return "accessibility";
  if (systemPreferences.getMediaAccessStatus("screen") !== "granted")
    return "screen";
  return "ready";
}

export async function desktopStatus(openSettings: boolean) {
  const current = status();
  if (openSettings && (current === "screen" || current === "accessibility")) {
    const pane = current === "screen" ? "ScreenCapture" : "Accessibility";
    await shell.openExternal(
      "x-apple.systempreferences:com.apple.preference.security?Privacy_" + pane,
    );
  }
  return current;
}

// A local stdio driver shares the provider's lifetime. No system prompts at startup.
export function computerServer(): ComputerServer | undefined {
  if (status() !== "ready") return;
  return {
    command: driverPath(),
    args: ["mcp", "--direct", "--embedded"],
    env: { CUA_DRIVER_RS_HOME: join(app.getPath("userData"), "computer-use") },
  };
}
