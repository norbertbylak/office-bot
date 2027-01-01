import { useState, type DragEvent } from "react";
import { useTranslation } from "react-i18next";
import { ChevronDown } from "lucide-react";
import { ticketLocked, type Ticket } from "#shared/work/tickets";
import { stageLabel } from "../../shared/work/stageLabel";
import { StageMark } from "../../shared/work/StageMark";
import {
  useWorkAction,
  WorkError,
  type WorkProps,
} from "../../shared/work/WorkUI";
import { stageChange } from "#shared/work/editableFields";
import { movableStage, type ticketGroups } from "#shared/work/ticketGroups";
import { TicketRow, ticketTransferType } from "./TicketRow";

interface TicketListProps extends Pick<WorkProps, "assignments" | "board"> {
  groups: ReturnType<typeof ticketGroups>["groups"];
  showGoals: boolean;
  onOpen: (ticket: Ticket) => void;
  onGoal: (id: number | null) => void;
}

export function TicketList({
  board,
  groups,
  assignments,
  showGoals,
  onOpen,
  onGoal,
}: TicketListProps) {
  const { t } = useTranslation();
  const [dragged, setDragged] = useState<Ticket>();
  const move = useWorkAction();
  const goals = new Map(board.goals.map((goal) => [goal.id, goal.name]));
  const members = new Map(
    assignments.map((member) => [member.agent.id, member]),
  );
  const byId = new Map(board.tickets.map((ticket) => [ticket.id, ticket]));

  function canDrop(id: string) {
    return (
      dragged && movableStage(id) && dragged.status !== id && !move.pending
    );
  }

  function allowDrop(event: DragEvent, id: string) {
    if (canDrop(id)) {
      event.preventDefault();
      event.dataTransfer.dropEffect = "move";
    }
  }

  function drop(event: DragEvent, id: string) {
    if (
      !dragged ||
      !canDrop(id) ||
      event.dataTransfer.getData(ticketTransferType) !== String(dragged.id)
    ) {
      return;
    }
    event.preventDefault();
    move.submit(stageChange(dragged, id));
    setDragged(undefined);
  }

  return (
    <>
      {move.error && <WorkError />}
      <div className="grid min-w-0 grid-cols-1 gap-4">
        {groups.map(({ id, label, items }) => (
          <details
            open
            key={id}
            className={
              "group min-w-0 rounded-2xl " +
              (canDrop(id)
                ? "outline-2 outline-offset-2 outline-accent/70"
                : "")
            }
            onDragOver={(event) => allowDrop(event, id)}
            onDrop={(event) => drop(event, id)}
          >
            <summary className="mb-2 flex list-none items-center gap-2 text-[13px] font-medium">
              <ChevronDown
                size={14}
                className="text-muted transition-transform group-not-open:-rotate-90"
              />
              <StageMark status={id} />
              {stageLabel(t, id, label)}
              <span className="text-xs text-muted">{items.length}</span>
            </summary>
            <div className="divide-y divide-line/50 overflow-hidden rounded-2xl border border-line/60 bg-panel">
              {!items.length && (
                <p className="px-4 py-4 text-xs text-muted">
                  {t("jobs.dropTicket")}
                </p>
              )}
              {items.map((item) => (
                <TicketRow
                  key={item.id}
                  item={item}
                  members={members}
                  byId={byId}
                  goal={
                    showGoals && item.goalId
                      ? goals.get(item.goalId)
                      : undefined
                  }
                  draggable={
                    movableStage(id) && !ticketLocked(item) && !move.pending
                  }
                  onDrag={setDragged}
                  onOpen={onOpen}
                  onGoal={onGoal}
                />
              ))}
            </div>
          </details>
        ))}
      </div>
    </>
  );
}
