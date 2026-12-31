import { Clock3 } from "lucide-react";
import { useTranslation } from "react-i18next";
import {
  schedules,
  workflowLimits,
  type Schedule,
} from "#shared/work/workflows";
import type { WorkflowForm } from "#shared/workspace/drafts";
import { caption, field } from "../../shared/work/WorkUI";

type Timing = Pick<WorkflowForm, "schedule" | "time" | "minutes">;

interface ScheduleProps {
  value: Timing;
  onChange: (change: Partial<Timing>) => void;
}

export function WorkflowSchedule({ value, onChange }: ScheduleProps) {
  const { t } = useTranslation();
  const { schedule, minutes, time } = value;

  return (
    <div className="flex items-end gap-3 rounded-xl bg-raised/50 p-3">
      <Clock3 size={18} className="mb-2.5 text-accent" />
      <label className={caption + " flex-1"}>
        {t("jobs.trigger")}
        <select
          value={schedule}
          className={field}
          onChange={(event) =>
            onChange({ schedule: event.target.value as Schedule })
          }
        >
          {schedules.map((key) => (
            <option key={key} value={key}>
              {t(`jobs.${key}`)}
            </option>
          ))}
        </select>
      </label>
      {schedule === "interval" && (
        <label className={caption + " w-32"}>
          {t("jobs.minutes")}
          <input
            className={field}
            required
            type="number"
            min={1}
            max={workflowLimits.intervalMinutes}
            value={minutes}
            onChange={(event) => onChange({ minutes: event.target.value })}
          />
        </label>
      )}
      {(schedule === "daily" || schedule === "weekdays") && (
        <label className={caption}>
          {t("jobs.time")}
          <input
            className={field}
            required
            type="time"
            value={time}
            onChange={(event) => onChange({ time: event.target.value })}
          />
        </label>
      )}
    </div>
  );
}
