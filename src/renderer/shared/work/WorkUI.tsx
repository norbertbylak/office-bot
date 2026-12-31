import { officeOwnerId } from "#shared/office/team";
import { pendingCommand } from "@office-bot/client";
import type { ComponentType } from "react";
import type { ReviewEntryProps } from "../workspace/ReviewEntry";
import { Dialog } from "radix-ui";
import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import {
  Eye,
  Folder,
  UserRound,
  UserRoundMinus,
  X,
  type LucideIcon,
} from "lucide-react";
import type { Assignment } from "#shared/office/team";
import type { WorkBoard, WorkCommand } from "#shared/work/board";
import {
  privateSpace,
  computerSpace,
  projectAccess,
  type Locations,
  type ThreadAddress,
} from "#shared/workspace/locations";
import { workspaceLabel } from "../workspace/workspaceLabel";
import { IconButton } from "../../ui/Controls";
import { agentChoices, WorkSelect } from "./WorkSelect";

export interface WorkProps {
  Review: ComponentType<ReviewEntryProps>;
  board: WorkBoard;
  assignments: readonly Assignment[];
  locations: Locations;
  manager: string;
  onPlan: () => void;
  onChat: (address: ThreadAddress) => void;
}

export const field =
  "block w-full min-w-0 rounded-lg border border-line bg-raised px-3 py-2 text-sm text-ink focus:border-accent/70 focus:outline-none";

export const caption =
  "flex min-w-0 flex-col gap-1.5 text-xs font-medium text-muted";

export const pageStyle =
  "@container h-full overflow-y-auto bg-stage scrollbar-none";

export const contentStyle =
  "mx-auto max-w-4xl space-y-6 px-4 py-6 pr-7 @md:px-8 @md:py-9";

export function useWorkAction() {
  const [submission] = useState(() =>
    pendingCommand(() => crypto.randomUUID()),
  );
  const [error, setError] = useState(false);
  const [pending, setPending] = useState(false);
  function submit(command: WorkCommand, after?: () => void) {
    if (pending) {
      return;
    }
    setError(false);
    setPending(true);
    void window.officeBot
      .changeWork(command, submission.idFor(command))
      .then(() => {
        submission.clear();
        after?.();
      })
      .catch(() => setError(true))
      .finally(() => setPending(false));
  }

  return { submit, pending, error };
}

export function WorkError() {
  const { t } = useTranslation();

  return (
    <p role="alert" className="text-sm text-accent">
      {t("jobs.error")}
    </p>
  );
}

interface HeadingProps {
  icon: LucideIcon;
  title: string;
  children: ReactNode;
}

export function Heading({ icon: Icon, title, children }: HeadingProps) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="flex items-center gap-3 text-xl font-semibold tracking-tight">
        <span className="grid size-9 place-items-center rounded-xl bg-accent/10 text-accent">
          <Icon size={20} />
        </span>
        {title}
      </h1>
      <div className="flex flex-wrap items-center gap-2">{children}</div>
    </header>
  );
}

interface SheetProps {
  title: ReactNode;
  wide?: boolean;
  children: ReactNode;
  onClose: () => void;
}

export function Sheet({ title, children, onClose, wide = false }: SheetProps) {
  const { t } = useTranslation();

  return (
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open) {
          onClose();
        }
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-30 bg-black/55 backdrop-blur-xs" />
        <Dialog.Content
          onEscapeKeyDown={(event) => {
            // Radix listens in capture, before an inline editor can handle Escape.
            if (
              event.target instanceof HTMLElement &&
              event.target.hasAttribute("data-local-escape")
            ) {
              event.preventDefault();
            }
          }}
          onOpenAutoFocus={(event) => {
            const initialFocus =
              event.currentTarget instanceof HTMLElement
                ? event.currentTarget.querySelector<HTMLElement>(
                    "[data-sheet-focus]:not(:disabled), input:not(:disabled)",
                  )
                : null;
            if (initialFocus) {
              event.preventDefault();
              initialFocus.focus();
            }
          }}
          aria-describedby={undefined}
          className={`fixed top-1/2 left-1/2 z-40 flex max-h-[90vh] w-[94vw] -translate-1/2 flex-col overflow-hidden rounded-3xl border border-line bg-panel shadow-2xl ${wide ? "max-w-[880px]" : "max-w-[560px]"}`}
        >
          <header className="flex shrink-0 items-center justify-between border-b border-line/60 px-6 py-3">
            <Dialog.Title className="text-sm font-semibold">
              {title}
            </Dialog.Title>
            <IconButton label={t("live.close")} onClick={onClose}>
              <X />
            </IconButton>
          </header>
          <div
            className={
              wide
                ? "flex min-h-0 flex-col"
                : "overflow-y-auto px-6 py-5 scrollbar-none"
            }
          >
            {children}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

interface OwnerProps extends Pick<WorkProps, "locations" | "assignments"> {
  value: string | null;
  project?: string | null | undefined;
  onProject?: (value: string) => void;
  onChange: (value: string) => void;
  optional?: boolean;
  disabled?: boolean;
}

export function Owner({
  value,
  project,
  assignments,
  locations,
  onChange,
  onProject,
  optional,
  disabled = false,
}: OwnerProps) {
  const { t } = useTranslation();
  const choices = agentChoices(assignments);
  if (optional) {
    choices.unshift({
      value: officeOwnerId,
      label: t("jobs.me"),
      icon: <UserRound size={18} />,
    });
    choices.unshift({
      value: "",
      label: t("station.unassigned"),
      icon: <UserRoundMinus size={18} />,
    });
  }
  const path =
    value && (project || locations.selected[value] || privateSpace(value));
  const projects =
    onProject && value
      ? [
          privateSpace(value),
          ...locations.projects,
          ...(path === computerSpace(value) ? [path] : []),
        ].flatMap((project) => {
          const address = { agentId: value, project };
          const level = projectAccess(locations, address);
          if (level === "none") {
            return [];
          }

          return [
            {
              value: project,
              label: workspaceLabel(address, t),
              detail: locations.projects.includes(project)
                ? project
                : undefined,
              icon: level === "read" ? <Eye size={16} /> : <Folder size={16} />,
            },
          ];
        })
      : [];

  return (
    <div className="min-w-0 flex-1">
      <div className={caption}>
        {t("jobs.assignee")}
        <WorkSelect
          label={t("jobs.assignee")}
          value={value ?? ""}
          choices={choices}
          disabled={disabled}
          onChange={onChange}
        />
      </div>
      {value && path && onProject && (
        <div className="mt-2">
          {projectAccess(locations, { agentId: value, project: path }) ===
            "none" && (
            <p className="mb-1 text-xs text-accent">{t("access.missing")}</p>
          )}
          <WorkSelect
            compact
            disabled={disabled}
            label={t("live.project")}
            value={path}
            choices={projects}
            onChange={onProject}
          />
        </div>
      )}
    </div>
  );
}
