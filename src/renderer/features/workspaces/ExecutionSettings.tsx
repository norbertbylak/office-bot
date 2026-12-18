import { ComputerStatus } from "../../shared/workspace/ComputerStatus";
import {
  Check,
  FolderLock,
  HardDrive,
  MousePointer2,
  ShieldCheck,
  UsersRound,
  X,
  Zap,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { agentPolicy, type ExecutionChange } from "#shared/workspace/execution";
import {
  hasRestrictedFolders,
  type Locations,
} from "#shared/workspace/locations";
import { WorkSelect, type Choice } from "../../shared/work/WorkSelect";

interface ExecutionProps {
  locations: Locations;
  agentId?: string;
  disabled: boolean;
  onChange: (change: ExecutionChange) => Promise<void>;
}

const rows = [
  {
    key: "fullAccess",
    icon: HardDrive,
    yes: "full",
    no: "workspace",
    off: FolderLock,
  },
  { key: "automatic", icon: Zap, yes: "auto", no: "ask", off: ShieldCheck },
  { key: "computerUse", icon: MousePointer2, yes: "on", no: "off", off: X },
] as const;

export function ExecutionSettings({
  locations,
  agentId,
  disabled,
  onChange,
}: ExecutionProps) {
  const { t } = useTranslation();
  const { defaults, overrides } = locations.execution;
  const configured = agentId
    ? agentPolicy(locations.execution, agentId)
    : defaults;
  const restricted = agentId && hasRestrictedFolders(locations, agentId);

  return (
    <section className="rounded-2xl border border-line bg-raised/50 p-3">
      <h3 className="mb-2 text-xs font-medium text-muted">
        {t(agentId ? "execution.agent" : "execution.team")}
      </h3>
      <div className="space-y-2">
        {rows.map(({ key, icon: Icon, yes, no, off: Off }) => {
          const selection = agentId ? overrides[agentId]?.[key] : defaults[key];
          const limited = restricted && key !== "automatic";
          const choices: Choice[] = [
            {
              value: "on",
              label: t(`execution.${yes}`),
              icon: <Check size={15} />,
            },
            {
              value: "off",
              label: t(`execution.${no}`),
              icon: <Off size={15} />,
            },
          ];
          if (agentId) {
            choices.unshift({
              value: "inherit",
              label:
                t(`execution.${defaults[key] ? yes : no}`) +
                " · " +
                t("access.default"),
              icon: <UsersRound size={15} />,
            });
          }
          let value = selection ? "on" : "off";
          if (selection === undefined) {
            value = "inherit";
          }

          return (
            <div className="flex items-center gap-2" key={key}>
              <Icon className="size-4 shrink-0 text-muted" />
              <span className="flex-1 text-[13px]">
                {t(`execution.${key}`)}
              </span>
              <div className="w-52 max-w-[57%]">
                <WorkSelect
                  compact
                  label={t(`execution.${key}`)}
                  disabled={disabled || Boolean(limited)}
                  value={limited ? "off" : value}
                  choices={choices}
                  onChange={(next) => {
                    void onChange({
                      kind: "execution",
                      agentId,
                      capability: key,
                      enabled: next === "inherit" ? null : next === "on",
                    });
                  }}
                />
              </div>
            </div>
          );
        })}
      </div>
      {restricted && (
        <p className="mt-2 text-xs leading-relaxed text-muted">
          {t("execution.restricted")}
        </p>
      )}
      {!restricted && configured.fullAccess && (
        <p className="mt-2 text-xs leading-relaxed text-muted">
          {t("execution.fullHint")}
        </p>
      )}
      {!restricted && !configured.fullAccess && configured.computerUse && (
        <p className="mt-2 text-xs leading-relaxed text-muted">
          {t("execution.desktopHint")}
        </p>
      )}
      {configured.automatic && (
        <p className="mt-2 text-xs leading-relaxed text-muted">
          {t("execution.autoHint")}
        </p>
      )}
      {!configured.automatic && (
        <p className="mt-2 text-xs leading-relaxed text-muted">
          {t("execution.askHint")}
        </p>
      )}
      {!restricted && configured.computerUse && <ComputerStatus />}
    </section>
  );
}
