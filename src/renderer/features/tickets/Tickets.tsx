import { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  CircleCheck,
  Plus,
  SlidersHorizontal,
  Ticket as TicketIcon,
  Tickets as TicketsIcon,
} from "lucide-react";
import type { Ticket } from "#shared/work/tickets";
import { Button, IconButton } from "../../ui/Controls";
import {
  Heading,
  contentStyle,
  pageStyle,
  type WorkProps,
} from "../../shared/work/WorkUI";
import { Planner } from "./Planner";
import { ticketGroups, type TicketFilter } from "#shared/work/ticketGroups";
import { TicketFilters } from "./TicketFilters";
import { TicketList } from "./TicketList";
import { StatusEditor } from "./editor/StatusEditor";
import { TicketDialog } from "./editor/TicketDialog";

const initialFilter: TicketFilter = {
  done: false,
  search: "",
  agentId: "",
  goalId: null,
};

interface TicketsProps extends Pick<
  WorkProps,
  "assignments" | "locations" | "board" | "onChat" | "Review"
> {
  onPlan: (agentId: string) => void;
}

export function Tickets({
  assignments,
  locations,
  board,
  onPlan,
  Review,
  onChat,
}: TicketsProps) {
  const { t } = useTranslation();
  const [editor, setEditor] = useState<Ticket | "new" | "statuses">();
  const [filter, setFilter] = useState(initialFilter);
  const { groups, open, completed, result } = ticketGroups(board, filter);

  function updateFilter(change: Partial<TicketFilter>) {
    setFilter((current) => ({ ...current, ...change }));
  }

  function showCreated(status: string) {
    setFilter({ ...initialFilter, done: status === "done" });
  }

  const onClose = () => setEditor(undefined);

  return (
    <section className={pageStyle}>
      <div className={contentStyle}>
        <Heading icon={TicketIcon} title={t("jobs.tickets")}>
          <Planner assignments={assignments} onPlan={onPlan} />
          <IconButton
            label={t("jobs.settings")}
            onClick={() => setEditor("statuses")}
          >
            <SlidersHorizontal />
          </IconButton>
          <Button tone="primary" onClick={() => setEditor("new")}>
            <Plus />
            {t("jobs.newTask")}
          </Button>
        </Heading>
        {!board.tickets.length && (
          <div className="flex flex-col items-center gap-3 rounded-3xl border border-line/60 bg-panel/60 px-6 py-16 text-center">
            <TicketsIcon
              size={42}
              strokeWidth={1.25}
              className="mb-2 -rotate-12 text-accent"
            />
            <h2 className="font-semibold">{t("jobs.empty")}</h2>
            <p className="max-w-xs text-sm text-muted">
              {t("jobs.emptyDetail")}
            </p>
          </div>
        )}
        {board.tickets.length > 0 && (
          <>
            <TicketFilters
              assignments={assignments}
              goals={board.goals}
              filter={filter}
              open={open}
              completed={completed}
              onChange={updateFilter}
            />
            {result && (
              <div className="flex flex-col items-center gap-3 rounded-2xl border border-line/60 bg-panel/60 px-4 py-9 text-center">
                <CircleCheck
                  size={30}
                  strokeWidth={1.5}
                  className="text-usage"
                />
                <h2 className="font-semibold">{t("jobs.caughtUp")}</h2>
                <p className="max-w-full truncate text-sm text-muted">
                  TASK-{result.id} · {result.title}
                </p>
                <Button
                  onClick={() =>
                    result.chat ? onChat(result.chat) : setEditor(result)
                  }
                >
                  {t("jobs.viewResult")}
                </Button>
              </div>
            )}
            {groups.every((group) => !group.items.length) && !result && (
              <p className="py-10 text-center text-sm text-muted">
                {t("jobs.none")}
              </p>
            )}
          </>
        )}

        <TicketList
          groups={groups}
          board={board}
          assignments={assignments}
          onOpen={setEditor}
          showGoals={!filter.goalId}
          onGoal={(goalId) => updateFilter({ goalId })}
        />
        {editor === "statuses" && (
          <StatusEditor board={board} onClose={onClose} />
        )}
        {editor && editor !== "statuses" && (
          <TicketDialog
            Review={Review}
            item={editor === "new" ? undefined : editor}
            onCreated={showCreated}
            board={board}
            assignments={assignments}
            locations={locations}
            onChat={onChat}
            onClose={onClose}
          />
        )}
      </div>
    </section>
  );
}
