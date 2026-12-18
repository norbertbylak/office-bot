import { useState } from "react";
import { useTranslation } from "react-i18next";
import { UserRound, X } from "lucide-react";
import {
  assignedToMe,
  pendingQuestion,
  type Ticket,
} from "#shared/work/tickets";
import { IconButton } from "../../ui/Controls";

interface NoticeProps {
  tickets: Ticket[];
  onOpen: (ticket: Ticket) => void;
}

function requests(tickets: Ticket[]) {
  return new Map(
    tickets
      .filter((item) => item.status !== "done" && assignedToMe(item))
      .map((item) => [item.id, pendingQuestion(item)?.id]),
  );
}

export function AssignmentNotice({ tickets, onOpen }: NoticeProps) {
  const { t } = useTranslation();
  const [previous, setPrevious] = useState(tickets);
  const [queue, setQueue] = useState<number[]>([]);

  // The initial board already has a count. Announce only new assignments or requests.
  if (previous !== tickets) {
    const before = requests(previous);
    const current = requests(tickets);
    const added = [...current.keys()].filter(
      (id) => !before.has(id) || before.get(id) !== current.get(id),
    );
    setPrevious(tickets);
    setQueue([
      ...new Set([...added, ...queue.filter((id) => current.has(id))]),
    ]);
  }

  const item = tickets.find((ticket) => ticket.id === queue[0]);
  if (!item) {
    return null;
  }
  const dismiss = () => setQueue(queue.slice(1));

  return (
    <div
      role="status"
      className="fixed bottom-4 left-16 z-20 flex max-w-[min(22rem,75vw)] items-center gap-2 rounded-2xl border border-line bg-panel p-2 text-ink shadow-xl"
    >
      <button
        type="button"
        className="flex min-w-0 flex-1 items-center gap-3 rounded-xl p-2 text-left hover:bg-hover"
        onClick={() => {
          dismiss();
          onOpen(item);
        }}
      >
        <UserRound size={18} className="shrink-0 text-accent" />
        <span className="min-w-0">
          <span className="block text-xs text-accent">
            {t("jobs.assigned")}
          </span>
          <span className="block truncate text-sm font-medium">
            TASK-{item.id} · {item.title}
          </span>
        </span>
      </button>
      <IconButton label={t("live.close")} onClick={dismiss}>
        <X />
      </IconButton>
    </div>
  );
}
