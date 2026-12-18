import { MessageCircle, Target } from "lucide-react";
import { useTranslation } from "react-i18next";
import { ownerGuidance } from "#shared/work/guidance";
import type { Goal } from "#shared/work/board";
import type { Ticket } from "#shared/work/tickets";
import type { WorkProps } from "../../shared/work/WorkUI";
import { IconButton } from "../../ui/Controls";

interface GoalProgressProps extends GoalNotesProps, Pick<WorkProps, "onChat"> {
  goal: Goal;
  completed: number;
}

export function GoalProgress({
  goal,
  completed,
  tickets,
  onChat,
  onOpen,
}: GoalProgressProps) {
  const { t } = useTranslation();

  return (
    <section className="space-y-2 rounded-2xl border border-line bg-panel p-4">
      <div className="flex items-center gap-3">
        <Target className="shrink-0 text-accent" size={18} />
        <h2
          className="min-w-0 flex-1 truncate text-sm font-medium"
          title={goal.title}
        >
          {goal.title || t("jobs.workPlan")}
        </h2>
        <span className="text-xs text-muted tabular-nums">
          {completed} / {tickets.length}
        </span>
        <IconButton label={t("jobs.goalChat")} onClick={() => onChat(goal)}>
          <MessageCircle />
        </IconButton>
      </div>
      <div className="h-1 overflow-hidden rounded-full bg-line">
        <div
          className="h-full bg-usage"
          style={{
            width: (100 * completed) / tickets.length + "%",
          }}
        />
      </div>
      <GoalNotes tickets={tickets} onOpen={onOpen} />
    </section>
  );
}

interface GoalNotesProps {
  tickets: Ticket[];
  onOpen: (ticket: Ticket) => void;
}

function GoalNotes({ tickets, onOpen }: GoalNotesProps) {
  const { t } = useTranslation();
  const notes = ownerGuidance(tickets);
  if (!notes.length) {
    return null;
  }
  const byKey = new Map(tickets.map((ticket) => ["TASK-" + ticket.id, ticket]));

  return (
    <details className="text-xs text-muted">
      <summary className="w-fit cursor-pointer py-1 hover:text-ink">
        {t("jobs.guidance")} · {notes.length}
      </summary>
      {notes.map(({ key, question, text, at }) => (
        <button
          key={key + "-" + at + "-" + (question ?? text)}
          type="button"
          className="block w-full rounded-lg p-2 text-left hover:bg-hover"
          onClick={() => onOpen(byKey.get(key)!)}
        >
          <span className="mr-2 font-mono text-accent">{key}</span>
          {question && <span className="mr-2">{question}</span>}
          <span className="wrap-anywhere text-ink">{text}</span>
        </button>
      ))}
    </details>
  );
}
