import { useState } from "react";
import { useTranslation } from "react-i18next";
import { GitBranch } from "lucide-react";
import { isAutomaticStatus, type Ticket } from "#shared/work/tickets";
import type { Drafts } from "#shared/workspace/drafts";
import { stageLabel } from "../../../shared/work/stageLabel";
import { StageMark } from "../../../shared/work/StageMark";
import { WorkSelect } from "../../../shared/work/WorkSelect";
import {
  Owner,
  caption,
  WorkError,
  type WorkProps,
} from "../../../shared/work/WorkUI";
import { GoalSelect } from "../GoalSelect";
import { TicketChats } from "./TicketChats";

type FormDraft = Drafts[`ticket:${string}`];

interface TicketPropertiesProps extends Pick<
  WorkProps,
  "assignments" | "locations" | "board" | "onChat"
> {
  saved: Ticket | undefined;
  draft: FormDraft;
  disabled: boolean;
  waiting: boolean;
  onChange: (change: Partial<FormDraft>) => void;
  onClose: () => void;
}

export function TicketProperties({
  assignments,
  locations,
  board,
  onChat,
  saved,
  draft,
  disabled,
  waiting,
  onChange,
  onClose,
}: TicketPropertiesProps) {
  const { t } = useTranslation();
  const [folderError, setFolderError] = useState(false);

  const stages = board.statuses.filter(
    ({ id }) => !isAutomaticStatus(id) || id === draft.status,
  );
  const waitingStage = waiting
    ? board.statuses.find(({ id }) => id === "waiting")
    : undefined;

  function openFolder(id: number) {
    setFolderError(false);
    void window.officeBot
      .showTicketFolder(id)
      .catch(() => setFolderError(true));
  }

  return (
    <aside className="min-w-0 space-y-5 border-t border-line/70 bg-stage/30 p-5 sm:border-t-0 sm:border-l sm:py-7">
      <Owner
        assignments={assignments}
        locations={locations}
        optional
        disabled={disabled}
        value={draft.agentId}
        onChange={(agentId) => onChange({ agentId: agentId || null })}
      />
      <div className={caption}>
        {t("jobs.stage")}
        <WorkSelect
          label={t("jobs.stage")}
          value={draft.status}
          disabled={disabled}
          choices={stages.map((stage) => {
            const display =
              stage.id === "todo" && waitingStage ? waitingStage : stage;

            return {
              value: stage.id,
              label: stageLabel(t, display.id, display.label),
              icon: <StageMark status={display.id} />,
            };
          })}
          onChange={(status) => onChange({ status })}
        />
      </div>
      <GoalSelect
        goals={board.goals}
        goalId={draft.goalId}
        newGoal={draft.newGoal}
        disabled={disabled}
        onSelect={(goalId) => onChange({ goalId, newGoal: undefined })}
        onCreate={(newGoal) => onChange({ newGoal })}
      />
      {saved?.worktreeProject && (
        <div>
          <button
            type="button"
            className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-xs text-muted hover:bg-hover hover:text-ink"
            onClick={() => openFolder(saved.id)}
          >
            <GitBranch size={15} />
            {t("jobs.openWorktree")}
          </button>
          {folderError && <WorkError />}
        </div>
      )}
      {saved && (
        <TicketChats
          ticket={saved}
          assignments={assignments}
          onChat={onChat}
          onClose={onClose}
        />
      )}
    </aside>
  );
}
