import {
  Check,
  ChevronDown,
  Folder,
  LockKeyhole,
  Eye,
  Search,
} from "lucide-react";
import { Popover } from "radix-ui";
import { useState, type KeyboardEvent } from "react";
import { useTranslation } from "react-i18next";
import {
  projectAccess,
  privateSpace,
  type Locations,
  type ChatAddress,
} from "#shared/workspace/locations";
import { AddProject } from "./AddProject";
import { folderName, workspaceLabel } from "./workspaceLabel";

interface ProjectPickerProps {
  address: ChatAddress;
  locations: Locations;
  name: string;
  busy: boolean;
  compact: boolean;
  onChange: (locations: Locations) => void;
}

const row =
  "flex min-h-9 w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-sm hover:bg-hover aria-pressed:bg-hover focus-visible:bg-hover disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0";

function navigate(event: KeyboardEvent<HTMLDivElement>) {
  if (event.key !== "ArrowDown" && event.key !== "ArrowUp") {
    return;
  }
  const items = [
    ...event.currentTarget.querySelectorAll<HTMLElement>(
      "input,button:not(:disabled)",
    ),
  ];
  const index = items.indexOf(document.activeElement as HTMLElement);
  event.preventDefault();
  items[
    (index + (event.key === "ArrowDown" ? 1 : -1) + items.length) % items.length
  ]?.focus();
}

export function ProjectPicker({
  address,
  locations,
  name,
  busy,
  compact,
  onChange,
}: ProjectPickerProps) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(false);
  const own = privateSpace(address.agentId);
  const active = address.project;
  const label = workspaceLabel(address, t);
  const projects = locations.projects.filter(
    (project) => projectAccess(locations, { ...address, project }) !== "none",
  );
  const matches = projects.filter((path) =>
    path.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()),
  );

  async function select(location: string) {
    setPending(true);
    setError(false);
    try {
      const result = await window.officeBot.selectLocation(address, location);
      if (result) {
        onChange(result);
        setOpen(false);
      }
    } catch {
      setError(true);
    } finally {
      setPending(false);
    }
  }
  function mark(location: string) {
    return active === location && <Check className="ml-auto text-accent" />;
  }

  return (
    <Popover.Root
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        setQuery("");
        setError(false);
      }}
    >
      <Popover.Trigger
        type="button"
        disabled={busy}
        aria-label={
          compact ? t("live.workingFolder") + " · " + label : undefined
        }
        title={t("live.workingFolder") + " · " + label}
        className={`inline-flex h-8 max-w-full items-center justify-center rounded-full text-muted hover:bg-hover hover:text-ink disabled:opacity-40 ${compact ? "w-8 shrink-0" : "gap-2 px-3 text-[13px] font-medium"}`}
      >
        {projectAccess(locations, address) === "read" ? (
          <Eye size={16} aria-label={t("access.read")} />
        ) : (
          <Folder size={16} className="shrink-0" />
        )}
        {!compact && (
          <>
            <span className="truncate">{label}</span>
            <ChevronDown size={14} className="shrink-0" />
          </>
        )}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          side="top"
          align="start"
          sideOffset={8}
          collisionPadding={12}
          aria-label={t("live.workingFolder")}
          onKeyDown={navigate}
          className="z-[55] w-[min(320px,90vw)] rounded-2xl border border-line bg-panel p-2 text-ink shadow-xl"
        >
          <label className="mb-1 flex items-center gap-2 border-b border-line px-2.5 py-2 text-muted">
            <Search size={16} />
            <input
              aria-label={t("live.searchProjects")}
              placeholder={t("live.searchProjects")}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              className="min-w-0 flex-1 bg-transparent text-sm text-ink outline-none"
            />
          </label>
          <div className="max-h-48 overflow-y-auto scrollbar-none not-empty:mb-2">
            {matches.map((path) => (
              <button
                key={path}
                type="button"
                className={row}
                disabled={pending}
                title={path}
                aria-pressed={active === path}
                onClick={() => void select(path)}
              >
                <Folder />
                <span className="min-w-0 flex-1">
                  <span className="block truncate">{folderName(path)}</span>
                  {projects.some(
                    (other) =>
                      other !== path && folderName(other) === folderName(path),
                  ) && (
                    <small className="block truncate text-muted">{path}</small>
                  )}
                </span>
                {projectAccess(locations, { ...address, project: path }) ===
                  "read" && (
                  <span className="text-xs text-muted">{t("access.read")}</span>
                )}
                {mark(path)}
              </button>
            ))}
            {query && !matches.length && (
              <p className="p-2 text-xs text-muted">{t("live.noProjects")}</p>
            )}
          </div>
          <AddProject
            address={address}
            name={name}
            select
            onAdded={(next) => {
              onChange(next);
              setOpen(false);
            }}
          />
          <div className="mt-2 border-t border-line pt-1">
            <button
              type="button"
              className={row}
              disabled={pending}
              aria-pressed={active === own}
              onClick={() => void select(own)}
            >
              <LockKeyhole />
              {t("live.ownSpace")}
              {mark(own)}
            </button>
          </div>
          {error && (
            <p role="alert" className="p-2 text-xs text-muted">
              {t("live.locationError")}
            </p>
          )}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
