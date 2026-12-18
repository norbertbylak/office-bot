import {
  Files,
  Folder,
  Building2,
  CircleHelp,
  Cog,
  Ticket,
  Workflow,
} from "lucide-react";
import { providerIds } from "#shared/chat/providers";
import type { Directory } from "#shared/workspace/directory";
import { WorkspaceSwitcher } from "../../features/workspaces/WorkspaceSwitcher";
import { useState } from "react";
import { Popover, Separator } from "radix-ui";
import { useTranslation } from "react-i18next";
import { IconButton } from "../../ui/Controls";
import { RailPopover } from "../../ui/RailPopover";
import type { Providers } from "../../shared/providers/providerMonitor";
import { ProviderUsage } from "./ProviderUsage";

export type WorkspacePage = "office" | "tickets" | "workflow" | "files";

interface WorkspaceRailProps {
  onProjects: () => void;
  directory: Directory;
  setDirectory: (directory: Directory) => void;
  page: WorkspacePage;
  providers: Providers;
  onNavigate: (page: WorkspacePage) => void;
  attentionCount: number;
}

const railButton =
  "relative size-9 aria-[current=page]:bg-hover aria-[current=page]:text-ink data-[state=open]:bg-hover";

export function WorkspaceRail({
  directory,
  setDirectory,
  onProjects,
  page,
  providers,
  onNavigate,
  attentionCount,
}: WorkspaceRailProps) {
  const { t, i18n } = useTranslation();
  const [reset, setReset] = useState<"idle" | "done" | "error">("idle");

  return (
    <nav
      aria-label={t("rail.navigation")}
      className="flex h-full w-[52px] shrink-0 flex-col items-center justify-between py-3"
    >
      <div className="flex flex-col gap-1.5">
        <WorkspaceSwitcher directory={directory} setDirectory={setDirectory} />
        <IconButton
          className={railButton}
          hintSide="right"
          label={t("rail.office")}
          aria-current={page === "office" ? "page" : undefined}
          onClick={() => onNavigate("office")}
        >
          <Building2 />
        </IconButton>
        <IconButton
          className={railButton}
          hintSide="right"
          label={
            attentionCount
              ? t("rail.answerPending", { count: attentionCount })
              : t("jobs.tickets")
          }
          aria-current={page === "tickets" ? "page" : undefined}
          onClick={() => onNavigate("tickets")}
        >
          <Ticket />
          {attentionCount > 0 && (
            <span
              aria-hidden
              className="absolute -top-1 -right-1 min-w-4 rounded-full bg-accent px-1 text-[10px] leading-4 font-bold text-stage"
            >
              {attentionCount}
            </span>
          )}
        </IconButton>
        <IconButton
          className={railButton}
          hintSide="right"
          label={t("rail.workflow")}
          aria-current={page === "workflow" ? "page" : undefined}
          onClick={() => onNavigate("workflow")}
        >
          <Workflow />
        </IconButton>
        <IconButton
          className={railButton}
          hintSide="right"
          label={t("files.title")}
          aria-current={page === "files" ? "page" : undefined}
          onClick={() => onNavigate("files")}
        >
          <Files />
        </IconButton>
      </div>
      <div className="flex flex-col items-center gap-1.5">
        {providerIds.map((id) => (
          <ProviderUsage key={id} provider={id} info={providers[id]} />
        ))}
        <Separator.Root decorative className="my-1 h-px w-5 bg-line" />
        <RailPopover
          title={t("rail.help")}
          trigger={
            <IconButton
              label={t("rail.help")}
              className={railButton}
              hintSide="right"
            >
              <CircleHelp />
            </IconButton>
          }
        >
          <p className="leading-relaxed text-muted">{t("rail.controls")}</p>
        </RailPopover>
        <RailPopover
          title={t("rail.settings")}
          trigger={
            <IconButton
              label={t("rail.settings")}
              className={railButton}
              hintSide="right"
            >
              <Cog />
            </IconButton>
          }
        >
          <Popover.Close asChild>
            <button
              type="button"
              className="mb-3 flex w-full items-center gap-2 rounded-lg bg-raised px-3 py-2 hover:bg-hover"
              onClick={onProjects}
            >
              <Folder size={16} className="text-accent" />
              {t("access.projects")}
            </button>
          </Popover.Close>
          <dl className="grid grid-cols-[1fr_auto] items-center gap-y-2">
            <dt className="text-muted">{t("rail.appearance")}</dt>
            <dd className="text-right">{t("rail.dark")}</dd>
            <dt className="text-muted">{t("rail.language")}</dt>
            <dd>
              <div
                role="group"
                aria-label={t("rail.language")}
                className="flex rounded-lg bg-raised p-0.5"
              >
                {(["en", "pl"] as const).map((code) => (
                  <button
                    key={code}
                    type="button"
                    lang={code}
                    aria-pressed={i18n.language === code}
                    className="rounded-md px-2 py-1 text-xs text-muted transition-colors hover:text-ink aria-pressed:bg-hover aria-pressed:text-ink"
                    onClick={() => void i18n.changeLanguage(code)}
                  >
                    {t(`languages.${code}`)}
                  </button>
                ))}
              </div>
            </dd>
          </dl>
          <div className="mt-3 border-t border-line pt-3">
            <button
              type="button"
              className="w-full rounded-lg bg-raised px-2 py-2 text-[13px] hover:bg-hover disabled:text-usage"
              disabled={reset === "done"}
              onClick={() =>
                void window.officeBot
                  .resetSetup()
                  .then(() => setReset("done"))
                  .catch(() => setReset("error"))
              }
            >
              {t(reset === "done" ? "startup.resetDone" : "startup.reset")}
            </button>
            {reset === "error" && <p role="alert">{t("live.storageError")}</p>}
          </div>
        </RailPopover>
      </div>
    </nav>
  );
}
