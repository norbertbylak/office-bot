import { Check, MousePointerClick } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { mira, type Office } from "#shared/office/team";
import { desktopOperations, type DesktopAction } from "#shared/chat/desktop";
import type { Directory } from "#shared/workspace/directory";
import {
  privateSpace,
  computerSpace,
  type Locations,
  type ThreadAddress,
  type AccessChange,
} from "#shared/workspace/locations";
import { folderName } from "../shared/workspace/workspaceLabel";
import { Button } from "../ui/Controls";
import { DeleteButton, type DeleteResult } from "../ui/DeleteButton";

interface Props {
  action: DesktopAction;
  address: ThreadAddress;
  directory: Directory;
  office: Office;
  locations: Locations;
  onRemove: (id: string) => Promise<DeleteResult>;
  onLocations: (locations: Locations) => void;
  onDirectory: (directory: Directory) => void;
}

function resolveFolder(locations: Locations, label: string) {
  const paths = locations.projects.filter((path) => folderName(path) === label);
  if (paths.length !== 1) {
    throw new Error("Ambiguous folder");
  }

  return paths[0]!;
}

function permission(
  { action, target, project, value }: DesktopAction,
  locations: Locations,
): AccessChange {
  const agentId = target === "team" ? undefined : target;
  if (action === "projectAccess") {
    const path = resolveFolder(locations, project);
    if (agentId && value === "default") {
      return { kind: "agent", agentId, project: path, level: null };
    }
    if (value === "read" || value === "write" || value === "none") {
      return agentId
        ? { kind: "agent", agentId, project: path, level: value }
        : { kind: "team", project: path, level: value };
    }
  }
  if (
    (action === "automatic" || action === "fullAccess") &&
    (value === "on" || value === "off" || value === "default")
  ) {
    return {
      kind: "execution",
      agentId,
      capability: action,
      enabled: value === "default" ? null : value === "on",
    };
  }
  throw new Error("Unknown permission");
}

// No generic IPC dispatch. Only a user click invokes one of these existing desktop operations.
export function DesktopActionCard({
  action: proposal,
  address,
  directory,
  office,
  locations,
  onRemove,
  onLocations,
  onDirectory,
}: Props) {
  const { t, i18n } = useTranslation();
  const [state, setState] = useState<"ready" | "pending" | "done" | "error">(
    "ready",
  );
  const { action, target, value, project } = proposal;
  // Saved conversations can contain actions retired since the last launch.
  if (!desktopOperations.includes(action)) {
    return null;
  }

  const agent = office.assignments.find(
    (row) => row.agent.id === target,
  )?.agent;
  const api = window.officeBot;
  const deleting = action === "removeAgent" || action === "removeWorkspace";
  const picking =
    action === "addProject" ||
    action === "chooseFiles" ||
    action === "addSharedFiles";
  const editingAccess =
    action === "projectAccess" ||
    action === "automatic" ||
    action === "fullAccess";
  const workspace = directory.current;
  function subject() {
    if (action === "language" && (value === "pl" || value === "en")) {
      return t(`languages.${value}`);
    }
    if (action === "removeWorkspace") {
      return workspace.name;
    }
    if (action === "removeAgent") {
      return agent?.name;
    }
    if (action === "renameWorkspace") {
      return workspace.name + " → " + value;
    }
    if (action === "selectProject" && value === "@private") {
      return t("live.ownSpace");
    }
    if (action === "selectProject" && value === "@computer") {
      return t("live.fullAccess");
    }
    if (editingAccess) {
      let setting = value;
      if (
        value === "write" ||
        value === "read" ||
        value === "none" ||
        value === "default"
      ) {
        setting = t(`access.${value}`);
      }
      if (value === "on" || value === "off") {
        setting = t(`desktopAction.${value}`);
      }

      return [
        target === "team" ? t("access.team") : agent?.name,
        action === "projectAccess" && project,
        setting,
      ]
        .filter(Boolean)
        .join(" · ");
    }

    return picking ? "" : value;
  }
  async function run() {
    switch (action) {
      case "selectProject": {
        let path: string;
        if (value === "@private") {
          path = privateSpace(address.agentId);
        } else if (value === "@computer") {
          path = computerSpace(address.agentId);
        } else {
          path = resolveFolder(locations, value);
        }
        onLocations(await api.selectLocation(address, path));
        break;
      }
      case "addProject": {
        const next = await api.addProject(address, "write", true);
        if (!next) {
          return false;
        }
        onLocations(next);
        break;
      }
      case "addSharedFiles":
        return (await api.addSharedFiles()) !== null;
      case "chooseFiles":
        return api.chooseFiles(address);
      case "createWorkspace":
      case "renameWorkspace":
        onDirectory(
          await api.changeWorkspace({
            type: action === "createWorkspace" ? "create" : "rename",
            name: value,
          }),
        );
        break;
      case "switchWorkspace": {
        const entry = directory.entries.find((item) => item.name === value);
        if (!entry) {
          throw new Error("Unknown workspace");
        }
        await api.changeWorkspace({ type: "switch", id: entry.id });
        break;
      }
      case "language":
        if (value !== "pl" && value !== "en") {
          throw new Error("Unknown language");
        }
        await i18n.changeLanguage(value);
        break;
      case "projectAccess":
      case "fullAccess":
      case "automatic":
        onLocations(await api.changeAccess(permission(proposal, locations)));
        break;
      case "removeAgent":
      case "removeWorkspace":
        return false;
    }

    return true;
  }
  async function apply() {
    setState("pending");
    try {
      setState((await run()) ? "done" : "ready");
    } catch {
      setState("error");
    }
  }
  if (action === "removeAgent" && (!agent || target === mira.id)) {
    return null;
  }
  if (editingAccess && target !== "team" && !agent) {
    return null;
  }
  const title = t(`desktopAction.${action}`);

  return (
    <section className="flex items-center gap-3 rounded-2xl border border-line bg-raised/50 p-3 text-[13px]">
      <MousePointerClick size={18} className="shrink-0 text-accent" />
      <div className="min-w-0 flex-1 wrap-anywhere">
        <p className="font-medium">{title}</p>
        <p className="text-xs text-muted">{subject()}</p>
        {state === "error" && (
          <p role="alert" className="mt-1 text-xs text-coral">
            {t("live.operationFailed")}
          </p>
        )}
      </div>
      {deleting && (
        <DeleteButton
          label={title}
          name={subject() ?? ""}
          description={t(
            action === "removeAgent"
              ? "removal.agentDetail"
              : "removal.officeDetail",
          )}
          onConfirm={() =>
            action === "removeAgent"
              ? onRemove(target)
              : api.removeWorkspace(workspace.id)
          }
        />
      )}
      {!deleting && state === "done" && (
        <span className="flex items-center gap-1 text-usage">
          <Check size={15} />
          {t("desktopAction.done")}
        </span>
      )}
      {!deleting && state !== "done" && (
        <Button disabled={state === "pending"} onClick={() => void apply()}>
          {t(picking ? "desktopAction.choose" : "desktopAction.apply")}
        </Button>
      )}
    </section>
  );
}
