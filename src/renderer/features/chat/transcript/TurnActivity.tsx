import { useEffect, useState } from "react";
import { ChevronRight } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { Turn } from "#shared/chat/conversation";
import { PetPortrait } from "../../../shared/avatars/PetPortrait";

function RunningTime({ since }: { since: number }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const clock = window.setInterval(() => setNow(Date.now()), 1000);

    return () => window.clearInterval(clock);
  }, []);

  return <>{Math.max(0, Math.floor((now - since) / 1000))} s</>;
}

interface TurnActivityProps {
  turn: Turn;
  avatarIndex: number;
  agentName: string;
}

export function TurnActivity({
  turn,
  avatarIndex,
  agentName,
}: TurnActivityProps) {
  const { t } = useTranslation();
  const running = turn.status === "running";
  if (turn.startedAt === null) {
    return null;
  }
  const seconds =
    turn.finishedAt === null
      ? null
      : Math.max(0, Math.round((turn.finishedAt - turn.startedAt) / 1000));
  let label: string = t("work.activity");
  if (running) {
    const step = turn.steps.at(-1);
    const latest = step?.kind;
    label =
      latest === "rateLimitRetry" || latest === "retry"
        ? t(`work.${latest}`)
        : t("work.working", { name: agentName });
    if (step?.kind === "contact") {
      label = t("work.asking", { name: step.detail });
    }
  } else if (seconds !== null) {
    label = t("work.worked", { seconds: String(seconds) });
  }
  const heading = (
    <>
      {running && (
        <PetPortrait
          index={avatarIndex}
          className="size-7 shrink-0 object-contain motion-safe:animate-pulse"
        />
      )}
      <span>{label}</span>
      {running && (
        <span aria-hidden="true" className="text-xs tabular-nums">
          <RunningTime since={turn.startedAt} />
        </span>
      )}
    </>
  );
  const style = "flex w-fit items-center gap-1.5 text-xs text-muted";
  if (!turn.steps.length) {
    return <div className={style}>{heading}</div>;
  }

  return (
    <details className="group">
      <summary
        className={
          style +
          " cursor-pointer list-none rounded py-1 hover:text-ink [&::-webkit-details-marker]:hidden"
        }
      >
        {heading}
        <ChevronRight
          aria-hidden="true"
          className="size-3.5 transition-transform group-open:rotate-90 motion-reduce:transition-none"
        />
      </summary>
      <ol className="my-1.5 ml-1.5 space-y-1.5 border-l border-line pl-3 text-xs leading-relaxed text-muted">
        {turn.steps.map((step) => (
          <li key={step.id} className="whitespace-pre-wrap wrap-anywhere">
            {step.kind === "comment" || step.kind === "summary"
              ? step.detail
              : [t(`work.${step.kind}`), step.detail]
                  .filter(Boolean)
                  .join(" · ")}
          </li>
        ))}
      </ol>
    </details>
  );
}
