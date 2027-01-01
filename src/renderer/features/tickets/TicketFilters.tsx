import {
  Search,
  Target,
  UsersRound,
  UserRound,
  UserRoundMinus,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { officeOwnerId, type Assignment } from "#shared/office/team";
import type { Goal } from "#shared/work/board";
import { agentChoices, WorkSelect } from "../../shared/work/WorkSelect";
import { goalChoices } from "./GoalSelect";
import type { TicketFilter } from "#shared/work/ticketGroups";

interface TicketFiltersProps {
  assignments: readonly Assignment[];
  goals: Goal[];
  filter: TicketFilter;
  open: number;
  completed: number;
  onChange: (change: Partial<TicketFilter>) => void;
}

export function TicketFilters({
  assignments,
  goals,
  filter,
  open,
  completed,
  onChange,
}: TicketFiltersProps) {
  const { t } = useTranslation();
  const { done, agentId, search, goalId } = filter;

  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="flex rounded-lg bg-panel p-1 text-xs">
        {([false, true] as const).map((value) => (
          <button
            type="button"
            key={String(value)}
            aria-pressed={done === value}
            className="rounded-md px-3 py-1.5 text-muted aria-pressed:bg-hover aria-pressed:text-ink"
            onClick={() => onChange({ done: value })}
          >
            {t(value ? "jobs.done" : "jobs.open")}{" "}
            <span className="ml-1 text-muted">{value ? completed : open}</span>
          </button>
        ))}
      </div>
      <label className="flex min-w-36 flex-1 items-center gap-2 rounded-lg border border-line/80 px-3 py-2 text-xs text-muted focus-within:border-muted">
        <Search size={15} />
        <input
          aria-label={t("jobs.search")}
          placeholder={t("jobs.search")}
          value={search}
          onChange={(event) => onChange({ search: event.target.value })}
          className="min-w-0 flex-1 text-ink focus-visible:outline-none"
        />
      </label>
      {goals.length > 0 && (
        <div className="w-40">
          <WorkSelect
            compact
            label={t("jobs.goal")}
            value={String(goalId ?? "")}
            onChange={(value) => onChange({ goalId: Number(value) || null })}
            choices={[
              {
                value: "",
                label: t("jobs.allGoals"),
                icon: <Target size={16} />,
              },
              ...goalChoices(goals),
            ]}
          />
        </div>
      )}
      <div className="w-40">
        <WorkSelect
          compact
          label={t("jobs.assignee")}
          value={agentId}
          onChange={(agentId) => onChange({ agentId })}
          choices={[
            {
              value: "",
              label: t("jobs.all"),
              icon: <UsersRound size={16} />,
            },
            {
              value: officeOwnerId,
              label: t("jobs.myTickets"),
              icon: <UserRound size={16} />,
            },
            {
              value: "-",
              label: t("station.unassigned"),
              icon: <UserRoundMinus size={16} />,
            },
            ...agentChoices(assignments),
          ]}
        />
      </div>
    </div>
  );
}
