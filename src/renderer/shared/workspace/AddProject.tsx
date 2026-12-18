import { useState } from "react";
import {
  Check,
  ChevronDown,
  FolderPlus,
  LockKeyhole,
  UsersRound,
} from "lucide-react";
import { DropdownMenu } from "radix-ui";
import { useTranslation } from "react-i18next";
import {
  levels,
  type AccessLevel,
  type ChatAddress,
  type Locations,
} from "#shared/workspace/locations";

interface AddProjectProps {
  address: ChatAddress;
  name: string;
  select?: boolean;
  onAdded: (locations: Locations) => void;
}

export function AddProject({
  address,
  name,
  select = false,
  onAdded,
}: AddProjectProps) {
  const { t } = useTranslation();
  const [team, setTeam] = useState<AccessLevel>("write");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(false);
  const label = (level: AccessLevel) =>
    level === "none"
      ? t("access.only", { name })
      : t("access.share", { level: t(`access.${level}`) });
  async function add() {
    setError(false);
    setPending(true);
    try {
      const result = await window.officeBot.addProject(address, team, select);
      if (result) {
        onAdded(result);
      }
    } catch {
      setError(true);
    } finally {
      setPending(false);
    }
  }
  const Scope = team === "none" ? LockKeyhole : UsersRound;

  return (
    <div>
      <div className="flex items-center rounded-xl border border-accent/25 bg-accent/[0.06]">
        <button
          type="button"
          className="flex min-w-0 flex-1 items-center gap-2.5 rounded-l-xl px-3 py-2.5 text-left text-sm font-medium text-accent transition-colors hover:bg-accent/10"
          disabled={pending}
          onClick={() => void add()}
        >
          <FolderPlus className="size-4 shrink-0 text-accent" />
          <span className="min-w-0">
            {t("live.addProject")}
            <span
              className="mt-0.5 block truncate text-xs font-normal text-muted"
              title={label(team)}
            >
              {label(team)}
            </span>
          </span>
        </button>
        <DropdownMenu.Root>
          <DropdownMenu.Trigger
            type="button"
            aria-label={t("access.sharing")}
            disabled={pending}
            className="flex shrink-0 items-center gap-1 self-stretch rounded-r-xl border-l border-accent/20 px-3 text-accent transition-colors hover:bg-accent/10 data-[state=open]:bg-accent/15"
          >
            <Scope size={15} />
            <ChevronDown size={13} />
          </DropdownMenu.Trigger>
          <DropdownMenu.Portal>
            <DropdownMenu.Content
              className="z-[60] max-w-xs rounded-xl border border-line bg-panel p-1.5 text-sm shadow-xl"
              align="end"
              sideOffset={5}
              collisionPadding={10}
            >
              <DropdownMenu.Label className="px-2 py-1.5 text-xs text-muted">
                {t("access.sharing")}
              </DropdownMenu.Label>
              {levels.map((level) => (
                <DropdownMenu.Item
                  key={level}
                  onSelect={() => setTeam(level)}
                  className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-2 outline-none data-highlighted:bg-hover"
                >
                  <span className="size-4 shrink-0">
                    {team === level && (
                      <Check size={16} className="text-accent" />
                    )}
                  </span>
                  <span className="truncate">{label(level)}</span>
                </DropdownMenu.Item>
              ))}
            </DropdownMenu.Content>
          </DropdownMenu.Portal>
        </DropdownMenu.Root>
      </div>
      {error && (
        <p role="alert" className="p-2 text-xs text-coral">
          {t("access.addError")}
        </p>
      )}
    </div>
  );
}
