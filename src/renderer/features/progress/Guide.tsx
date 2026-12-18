import { useTranslation } from "react-i18next";
import { ArrowUpRight, Check, Clock3, Circle, LockKeyhole } from "lucide-react";
import {
  challenges,
  dailyLimit,
  firstDay,
  minutesPerStar,
  rewards,
  type FirstStep,
  type Progress,
} from "#shared/office/progress";
import { PetPortrait } from "../../shared/avatars/PetPortrait";
import { StarCount } from "./StarCount";

interface GuideProps {
  progress: Progress;
  name: string;
  avatar: number;
  onStart: (step: FirstStep) => void;
  canReview: boolean;
  onDismiss: () => void;
}

export function Guide({
  progress,
  name,
  avatar,
  onStart,
  onDismiss,
  canReview,
}: GuideProps) {
  const { t } = useTranslation();
  const next = firstDay.find((step) => !progress.completed.includes(step));

  return (
    <>
      <div className="mb-3 flex items-center gap-3 rounded-xl bg-gradient-to-br from-honey/15 to-coral/5 p-3">
        <PetPortrait
          index={avatar}
          className="size-14 shrink-0 drop-shadow-md"
        />
        <div>
          <h3 className="font-semibold">{name}</h3>
          <p className="mt-1 text-[13px] leading-5 text-ink/85">
            {t(
              `perks.${next === "result" && !canReview ? "waiting" : (next ?? "welcome")}`,
            )}
          </p>
        </div>
      </div>
      {firstDay.map((step, i) => {
        const done = progress.completed.includes(step);
        const current = step === next;
        const Icon = current ? ArrowUpRight : LockKeyhole;
        const inactive = done ? "bg-usage/10 text-usage" : "bg-raised";

        return (
          <button
            type="button"
            key={step}
            disabled={!current}
            onClick={() => onStart(step)}
            className="flex w-full items-center gap-3 rounded-xl px-2.5 py-3 text-left enabled:bg-raised enabled:hover:bg-hover disabled:text-muted"
          >
            <span
              className={`grid size-7 place-items-center rounded-full text-xs font-medium ${current ? "bg-honey text-panel" : inactive}`}
            >
              {done ? <Check size={15} /> : i + 1}
            </span>
            <span className="flex-1">{t(`perks.steps.${step}`)}</span>
            <StarCount value={rewards[step]} />
            {!done && <Icon size={14} />}
          </button>
        );
      })}
      {next && !progress.dismissed && (
        <button
          type="button"
          onClick={onDismiss}
          className="mt-2 w-full py-2 text-xs text-muted hover:text-ink"
        >
          {t("perks.dismiss")}
        </button>
      )}
    </>
  );
}

export function Challenges({ progress }: { progress: Progress }) {
  const { t } = useTranslation();

  return (
    <>
      {challenges.map((goal) => {
        const done = progress.completed.includes(goal);
        const Mark = done ? Check : Circle;

        return (
          <div
            key={goal}
            className="flex items-center gap-3 border-b border-line/60 px-1 py-3.5"
          >
            <Mark size={17} className={done ? "text-usage" : "text-muted"} />
            <span className="flex-1">{t(`perks.steps.${goal}`)}</span>
            <StarCount value={rewards[goal]} />
          </div>
        );
      })}
      <div className="mt-4 rounded-xl bg-raised p-3">
        <div className="flex items-center gap-2 font-medium">
          <Clock3 size={15} className="text-honey" />
          {t("perks.today")}
          <span className="ml-auto text-xs">
            {t("perks.minutes", { minutes: String(progress.todayMinutes) })}
          </span>
        </div>
        <progress
          aria-label={t("perks.today")}
          value={progress.todayMinutes}
          max={dailyLimit * minutesPerStar}
          className="my-3 block h-1.5 w-full appearance-none overflow-hidden rounded-full [&::-webkit-progress-bar]:bg-line [&::-webkit-progress-value]:bg-honey"
          style={{
            maskImage: `repeating-linear-gradient(to right, black 0 calc(${100 / dailyLimit}% - 4px), transparent 0 ${100 / dailyLimit}%)`,
          }}
        />
        <p className="text-xs leading-5 text-muted">
          {t("perks.rate", {
            minutes: String(minutesPerStar),
            limit: String(dailyLimit),
          })}
        </p>
      </div>
    </>
  );
}
