import { Plus, Target, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { Goal } from "#shared/work/board";
import { ticketLimits } from "#shared/work/tickets";
import { WorkSelect } from "../../shared/work/WorkSelect";
import { caption } from "../../shared/work/WorkUI";

export function goalChoices(goals: Goal[]) {
  return goals.map(({ id, name }) => ({
    value: String(id),
    label: name,
    icon: <Target size={16} className="text-accent" />,
  }));
}

function focusGoalName(input: HTMLInputElement | null) {
  input?.focus();
}

interface GoalSelectProps {
  goals: Goal[];
  goalId: number | null | undefined;
  newGoal: string | undefined;
  disabled: boolean;
  onSelect: (id: number | null) => void;
  onCreate: (name: string | undefined) => void;
}

export function GoalSelect({
  goals,
  goalId,
  newGoal,
  disabled,
  onSelect,
  onCreate,
}: GoalSelectProps) {
  const { t } = useTranslation();

  return (
    <div className={caption}>
      {t("jobs.goal")}
      {newGoal === undefined ? (
        <WorkSelect
          label={t("jobs.goal")}
          value={String(goalId ?? "")}
          disabled={disabled}
          choices={[
            { value: "", label: t("jobs.noGoal"), icon: <Target size={16} /> },
            ...goalChoices(goals),
            {
              value: "new",
              label: t("jobs.newGoal"),
              icon: <Plus size={16} />,
            },
          ]}
          onChange={(value) => {
            if (value === "new") {
              onCreate("");
            } else {
              onSelect(Number(value) || null);
            }
          }}
        />
      ) : (
        <div className="flex min-h-11 items-center gap-2 rounded-xl border border-line bg-raised/80 pr-2 pl-3 focus-within:border-accent">
          <Target className="shrink-0 text-accent" size={16} />
          <input
            ref={focusGoalName}
            data-local-escape
            aria-label={t("jobs.goalName")}
            placeholder={t("jobs.goalName")}
            value={newGoal}
            disabled={disabled}
            maxLength={ticketLimits.goalName}
            className="min-w-0 flex-1 text-[13px] text-ink outline-none placeholder:text-muted"
            onChange={(event) => onCreate(event.currentTarget.value)}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                event.preventDefault();
                event.stopPropagation();
                onCreate(undefined);
              }
            }}
          />
          <button
            type="button"
            disabled={disabled}
            className="rounded-full p-1 text-muted hover:bg-hover hover:text-ink"
            aria-label={t("jobs.cancelGoal")}
            onClick={() => onCreate(undefined)}
          >
            <X size={14} />
          </button>
        </div>
      )}
    </div>
  );
}
