import { createHash } from "node:crypto";
import { mkdirSync, realpathSync, statSync } from "node:fs";
import { join } from "node:path";
import {
  computerSpace,
  privateSpace,
  type ChatAddress,
} from "#shared/workspace/locations";
import type { TicketCheckout } from "./ticket-worktree";
import { sharedDirectory } from "./shared-files";

export interface ComputerServer {
  command: string;
  args: string[];
  env: Record<string, string>;
}

export interface RunWorkspace {
  desktop?: ComputerServer;
  directory: string;
  worktree?: TicketCheckout;
  fullAccess: boolean;
  automatic?: boolean;
  computerUse?: boolean;
  sharedDirectory?: string;
  consultation?: boolean;
  readOnly?: boolean;
  readableFiles?: string[];
}

// Provider integrations can operate outside the CLI's filesystem sandbox.
export function usesProviderTools(workspace: RunWorkspace) {
  return workspace.fullAccess && !workspace.readOnly && !workspace.consultation;
}

export function privateAgentPath(dataDir: string, agentId: string) {
  const id = createHash("sha256").update(agentId).digest("hex");
  return join(realpathSync(dataDir), "agents", id);
}

// Chat addresses are checked against the saved assignment before resolution.
export function resolveWorkspace(
  dataDir: string,
  address: ChatAddress,
): RunWorkspace {
  const legacyComputer = address.project === computerSpace(address.agentId);
  let directory = address.project;
  if (legacyComputer || directory === privateSpace(address.agentId)) {
    directory = privateAgentPath(dataDir, address.agentId);
    mkdirSync(directory, { recursive: true, mode: 0o700 });
  }
  // Reject a moved folder or an unexpected symbolic link instead of following
  // it into a location the user did not select.
  if (
    realpathSync(directory) !== directory ||
    !statSync(directory).isDirectory()
  )
    throw new Error("Workspace unavailable");
  return {
    directory,
    fullAccess: false,
    sharedDirectory: sharedDirectory(dataDir),
  };
}

// Non-project questions and office administration get an isolated directory.
export function consultationWorkspace(dataDir: string): RunWorkspace {
  const directory = join(realpathSync(dataDir), "consultations");
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  if (realpathSync(directory) !== directory)
    throw new Error("Invalid consultation directory");
  return { directory, fullAccess: false, consultation: true };
}
