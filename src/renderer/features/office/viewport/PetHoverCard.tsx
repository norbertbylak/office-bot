import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import type { Badge } from "../activity";
import type { ScreenPoint } from "../camera";

interface PetHoverCardProps {
  name: string;
  badge: Badge | undefined;
  jobTitle: string | undefined;
  point: ScreenPoint;
  bounds: DOMRect;
}

export function PetHoverCard({
  name,
  jobTitle,
  badge,
  point,
  bounds,
}: PetHoverCardProps) {
  const { t } = useTranslation();
  const [now, setNow] = useState(Date.now);
  const started = badge?.startedAt;
  useEffect(() => {
    if (!started) {
      return;
    }
    const timer = setInterval(() => setNow(Date.now()), 1000);

    return () => clearInterval(timer);
  }, [started]);
  const seconds = started ? Math.floor(Math.max(0, now - started) / 1000) : 0;
  const left = Math.max(
    8,
    Math.min(bounds.width - 236, point.x - bounds.left + 14),
  );
  const offset = (jobTitle ? 62 : 44) + (badge ? 52 : 0);
  const top = Math.max(
    8,
    Math.min(bounds.height - offset, point.y - bounds.top - offset),
  );

  return (
    <div
      role="tooltip"
      style={{ left, top }}
      className="pointer-events-none absolute z-10 w-max max-w-56 rounded-lg border border-line bg-panel/95 px-2.5 py-1.5 text-[13px] font-medium text-ink shadow-lg"
    >
      <span className="block truncate">{name}</span>
      {jobTitle && (
        <span className="block truncate text-xs font-normal text-muted">
          {jobTitle}
        </span>
      )}
      {badge && (
        <div className="mt-1 border-t border-line pt-1 text-xs">
          {badge.ticket && (
            <p className="truncate">
              TASK-{badge.ticket.id} · {badge.ticket.title}
            </p>
          )}
          <span className="text-accent">
            {t(`floor.${badge.state}`)}
            {started &&
              " · " +
                Math.floor(seconds / 60) +
                ":" +
                String(seconds % 60).padStart(2, "0")}
          </span>
        </div>
      )}
    </div>
  );
}
