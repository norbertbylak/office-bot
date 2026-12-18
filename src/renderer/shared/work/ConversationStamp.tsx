import { useTranslation } from "react-i18next";
import type { Conversation } from "#shared/chat/conversation";

export function ConversationStamp({ last }: { last: Conversation["last"] }) {
  const { t, i18n } = useTranslation();
  if (!last) {
    return null;
  }
  const { status, at } = last;
  const date = new Date(at);
  const stopped = status === "stopped" || status === "interrupted";

  return (
    <span className="flex shrink-0 items-center gap-1.5 text-[11px] font-normal text-muted tabular-nums">
      {status !== "complete" && (
        <span className={status === "running" ? "text-usage" : "text-accent"}>
          {status === "running"
            ? t("jobs.working")
            : t(stopped ? "jobs.stopped" : "jobs.failed")}
        </span>
      )}
      <time
        dateTime={date.toISOString()}
        title={date.toLocaleString(i18n.language)}
      >
        {date.toLocaleString(i18n.language, {
          day: "numeric",
          month: "short",
          hour: "2-digit",
          minute: "2-digit",
        })}
      </time>
    </span>
  );
}
