import { hash } from "node:crypto";
import { realpathSync } from "node:fs";
import {
  managementCommand,
  RemoteError,
  type Management,
  type OfficeRequest,
} from "@office-bot/shared";
import { DuplicateAgentName } from "#shared/office/team";
import { chatTopic } from "#shared/workspace/bridge";
import { removeAgent, type WorkspaceRuntime } from "./host";
import { ProjectAccessDenied } from "./project-access";

export interface HostActions {
  confirmOffice: (
    office: string,
    device: string,
    command: OfficeRequest,
  ) => Promise<boolean>;
  reload: () => void;
  language: (language: "pl" | "en") => void;
  pickProject: () => Promise<string | null>;
  showTicketFolder: (runtime: WorkspaceRuntime, id: number) => Promise<void>;
  showSharedFolder: (runtime: WorkspaceRuntime, path?: string) => Promise<void>;
  addSharedFiles: (
    runtime: WorkspaceRuntime,
    authorize: () => void,
  ) => Promise<number | null>;
}

function settings({ store, service }: WorkspaceRuntime) {
  const office = store.office();
  const locations = store.locations();
  const requests = service.requests.list();
  const progress = store.progress.read();
  const revision = hash(
    "sha256",
    JSON.stringify([
      office,
      locations,
      requests,
      progress.owned,
      progress.placed,
    ]),
  );
  return { office, locations, requests, progress, revision };
}

export function managementView(
  runtime: WorkspaceRuntime,
  roots: readonly string[],
  local: boolean,
): Management {
  const state = settings(runtime);
  const { workflows, runs, statuses, goals } = runtime.store.work.board();
  return {
    ...state,
    workflows: workflows.map((flow) => {
      const view = { ...flow };
      delete view.state;
      delete view.checkpoints;
      return view;
    }),
    runs: runs.map((run) => {
      const view = { ...run };
      delete view.pendingState;
      delete view.checkpoints;
      return view;
    }),
    goals,
    statuses,
    local,
    projects: roots.filter((root) => !state.locations.projects.includes(root)),
  };
}

export async function manage(
  runtime: WorkspaceRuntime,
  [input, revision]: unknown[],
  roots: readonly string[],
  local: HostActions | undefined,
  canManage: () => boolean,
) {
  const command = managementCommand.parse(input);
  const { store, service, changed } = runtime;
  function verify() {
    if (!canManage()) throw new RemoteError("management");
    if (revision !== settings(runtime).revision)
      throw new RemoteError("conflict");
  }
  verify();
  if (command.type === "removeAgent") {
    const result = removeAgent(runtime, command.agentId);
    if (typeof result === "string") throw new RemoteError(result);
    changed("team");
    return;
  }
  runtime.pending++;
  try {
    switch (command.type) {
      case "hire": {
        const { avatarIndex, ...profile } = command.profile;
        const office = store.change({
          type: "addAgent",
          agent: { ...profile, id: command.id },
          avatarIndex,
          teamId: store.office().teams[0]!,
        });
        if (!office.assignments.some((a) => a.agent.id === command.id))
          throw new RemoteError("invalid");
        changed("team");
        return;
      }
      case "editAgent":
      case "selectModel":
      case "selectProvider":
        store.access.agent(command.agentId);
        store.change(command);
        changed("team");
        return;
      case "decide":
        service.requests.decide(command.id, command.decision);
        changed("team", "requests");
        return;
      case "access":
        store.access.change(command.change);
        for (const { agent } of store.office().assignments)
          changed(chatTopic(agent.id));
        changed("team", "history");
        return;
      case "project":
      case "selectLocation":
      case "memory": {
        const { agentId, project, thread } = command;
        const address = { agentId, project, ...(thread && { thread }) };
        store.checkAddress(address);
        if (command.type === "memory") {
          const current = store
            .memories(address)
            .find((item) => item.id === command.id);
          if (!current || current.text !== command.previous)
            throw new RemoteError("conflict");
          store.updateMemory(address, command.id, command.text);
          changed("memory");
          return;
        }
        if (command.type === "project") {
          let root = command.root;
          if (root === null) {
            if (!local) throw new RemoteError("hostOnly");
            root = await local.pickProject();
            verify();
            if (!root) throw new RemoteError("cancelled");
          } else if (!roots.includes(root) || realpathSync(root) !== root)
            throw new RemoteError("project");
          store.addProject(address, root, command.level, false);
        } else store.selectLocation(address, command.destination);
        changed(chatTopic(agentId), "history", "team");
        return;
      }
      case "retry": {
        const { agentId, thread, id } = command;
        const { project, projectUnavailable } = store.access.threadProject(
          agentId,
          thread,
        );
        if (projectUnavailable) throw new RemoteError("project");
        service.retryMessage({ agentId, thread, project }, id, true, {
          canManage,
        });
        return;
      }
      case "buy":
      case "store":
      case "place":
      case "dismiss":
      case "viewResult":
        store.progress.change(command);
        changed("progress");
        return;
      case "showSharedFolder":
      case "showTicketFolder":
      case "addSharedFiles":
        if (!local) throw new RemoteError("hostOnly");
        if (command.type === "showTicketFolder")
          await local.showTicketFolder(runtime, command.id);
        else if (command.type === "addSharedFiles") {
          if ((await local.addSharedFiles(runtime, verify)) === null)
            throw new RemoteError("cancelled");
        } else await local.showSharedFolder(runtime);
    }
  } catch (error) {
    if (error instanceof DuplicateAgentName) throw new RemoteError("duplicate");
    if (error instanceof ProjectAccessDenied) throw new RemoteError("project");
    if (error instanceof Error && /in use|busy/i.test(error.message))
      throw new RemoteError("busy");
    if (error instanceof Error && /stale/i.test(error.message))
      throw new RemoteError("conflict");
    throw error;
  } finally {
    runtime.pending--;
  }
}
