import { useState } from "react";
import {
  ChevronRight,
  Eye,
  Folder,
  LockKeyhole,
  PencilLine,
  UsersRound,
} from "lucide-react";
import { Dialog } from "radix-ui";
import { ExecutionSettings } from "./ExecutionSettings";
import { useTranslation } from "react-i18next";
import {
  levels,
  type AccessChange,
  type AccessLevel,
  type Locations,
  type ProjectPolicy,
  privateSpace,
} from "#shared/workspace/locations";
import type { Assignment } from "#shared/office/team";
import { WorkSelect, type Choice } from "../../shared/work/WorkSelect";
import { Sheet } from "../../shared/work/WorkUI";
import { Button } from "../../ui/Controls";
import { PetPortrait } from "../../shared/avatars/PetPortrait";
import { ProjectPicker } from "../../shared/workspace/ProjectPicker";
import { AddProject } from "../../shared/workspace/AddProject";
import { folderName } from "../../shared/workspace/workspaceLabel";

interface SettingsProps {
  member: Assignment;
  locations: Locations;
  onChange: (next: Locations) => void;
}

function useAccess({ member: { agent }, locations, onChange }: SettingsProps) {
  const { t } = useTranslation();
  const [error, setError] = useState(false);
  const [pending, setPending] = useState(false);
  async function update(command: AccessChange) {
    setError(false);
    setPending(true);
    try {
      onChange(await window.officeBot.changeAccess(command));
    } catch {
      setError(true);
    } finally {
      setPending(false);
    }
  }
  const address = {
    agentId: agent.id,
    project: locations.selected[agent.id] ?? privateSpace(agent.id),
  };

  return {
    address,
    update,
    pending,
    error: error && (
      <p role="alert" className="text-xs text-coral">
        {t("access.busy")}
      </p>
    ),
    add: <AddProject name={agent.name} address={address} onAdded={onChange} />,
  };
}

interface PermissionProps {
  project: string;
  policy: ProjectPolicy;
  user?: string;
  label: string;
  controls: ReturnType<typeof useAccess>;
}

const icons = { write: PencilLine, read: Eye, none: LockKeyhole };
function Permission({
  project,
  policy,
  user,
  label,
  controls,
}: PermissionProps) {
  const { t } = useTranslation();
  const choices: Choice[] = levels.map((level) => {
    const Icon = icons[level];

    return {
      value: level,
      label: t(`access.${level}`),
      icon: <Icon size={15} />,
    };
  });
  const selected = user ? policy.overrides[user] : policy.team;
  if (user) {
    choices.unshift({
      value: "inherit",
      label: t(`access.${policy.team}`) + " · " + t("access.default"),
      icon: <UsersRound size={15} />,
    });
  }

  return (
    <div className="w-52 shrink-0">
      <WorkSelect
        compact
        label={label}
        disabled={controls.pending}
        value={selected ?? "inherit"}
        choices={choices}
        onChange={(value) => {
          const level = value as AccessLevel;
          void controls.update(
            user
              ? {
                  kind: "agent",
                  project,
                  agentId: user,
                  level: value === "inherit" ? null : level,
                }
              : { kind: "team", project, level },
          );
        }}
      />
    </div>
  );
}

export function AgentAccess(props: SettingsProps) {
  const {
    member: { agent },
    locations,
  } = props;
  const { t } = useTranslation();
  const controls = useAccess(props);

  return (
    <div className="space-y-4 text-sm">
      <div className="flex items-center justify-between gap-3 rounded-xl bg-raised px-3 py-2">
        <div className="shrink-0">
          <div className="font-medium">{t("live.workingFolder")}</div>
          <div className="text-xs text-muted">{t("live.folderHint")}</div>
        </div>
        <ProjectPicker
          address={controls.address}
          locations={locations}
          name={agent.name}
          busy={controls.pending}
          compact={false}
          onChange={props.onChange}
        />
      </div>
      <ExecutionSettings
        locations={locations}
        agentId={agent.id}
        disabled={controls.pending}
        onChange={controls.update}
      />
      <div className="flex items-center gap-2 text-muted">
        <LockKeyhole size={15} />
        {t("live.ownSpace")}
        <span className="ml-auto text-xs">{t("access.write")}</span>
      </div>
      <div className="divide-y divide-line border-t border-line">
        {locations.projects.map((project) => (
          <div key={project} className="flex items-center gap-2 py-2">
            <Folder className="size-4 shrink-0 text-muted" />
            <span className="min-w-0 flex-1 truncate" title={project}>
              {folderName(project)}
            </span>
            <Permission
              label={project}
              project={project}
              user={agent.id}
              policy={locations.policies[project]!}
              controls={controls}
            />
          </div>
        ))}
      </div>
      {controls.error}
      <div className="flex justify-end">
        <Dialog.Close asChild>
          <Button>{t("live.close")}</Button>
        </Dialog.Close>
      </div>
    </div>
  );
}

interface ProjectsProps extends SettingsProps {
  assignments: readonly Assignment[];
  onClose: () => void;
}

export function ProjectSettings(props: ProjectsProps) {
  const { t } = useTranslation();
  const { locations, assignments, onClose } = props;
  const controls = useAccess(props);
  const [expanded, setExpanded] = useState<string | undefined>(
    locations.projects[0],
  );

  return (
    <Sheet title={t("access.projects")} onClose={onClose}>
      <div className="space-y-3 text-sm">
        <ExecutionSettings
          locations={locations}
          disabled={controls.pending}
          onChange={controls.update}
        />
        <p className="mb-4 text-[13px] leading-relaxed text-muted">
          {t("access.hint")}
        </p>
        {locations.projects.map((project) => {
          const policy = locations.policies[project]!;
          const open = expanded === project;

          return (
            <div key={project} className="rounded-2xl border border-line">
              <button
                type="button"
                className="flex w-full items-center gap-3 rounded-2xl p-3 text-left hover:bg-hover"
                aria-expanded={open}
                onClick={() => setExpanded(open ? undefined : project)}
              >
                <Folder className="size-5 shrink-0 text-accent" />
                <span className="min-w-0 flex-1 font-medium">
                  {folderName(project)}
                  <span
                    className="block truncate text-xs font-normal text-muted"
                    title={project}
                  >
                    {project}
                  </span>
                </span>
                {!open && (
                  <span className="text-xs text-muted">
                    {t(`access.${policy.team}`)}
                  </span>
                )}
                <ChevronRight
                  className="size-4 shrink-0 text-muted transition-transform aria-expanded:rotate-90"
                  aria-expanded={open}
                />
              </button>
              {open && (
                <div className="mx-3 border-t border-line pb-2">
                  <div className="flex items-center gap-2 border-b border-line py-3">
                    <UsersRound size={18} className="mx-1 text-muted" />
                    <span className="flex-1">{t("access.team")}</span>
                    <Permission
                      label={t("access.team")}
                      project={project}
                      policy={policy}
                      controls={controls}
                    />
                  </div>
                  {assignments.map(({ agent, avatarIndex }) => (
                    <div
                      key={agent.id}
                      className="mt-2 flex items-center gap-2"
                    >
                      <PetPortrait
                        index={avatarIndex}
                        className="size-7 shrink-0 object-contain"
                      />
                      <span className="min-w-0 flex-1 truncate">
                        {agent.name}
                      </span>
                      <Permission
                        label={agent.name}
                        user={agent.id}
                        project={project}
                        policy={policy}
                        controls={controls}
                      />
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
        {controls.add}
        {controls.error}
      </div>
    </Sheet>
  );
}
