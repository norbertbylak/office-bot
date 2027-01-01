import type { DragEvent } from "react";
import { useTranslation } from "react-i18next";
import { Play, Target, UserRound } from "lucide-react";
import { officeOwnerId, type Assignment } from "#shared/office/team";
import { remainingDependencies } from "#shared/work/dependencies";
import { outputVersion, ownerReply } from "#shared/work/decision";
import {
  assignedToMe,
  pendingQuestion,
  rejected,
  type Ticket,
} from "#shared/work/tickets";
import { IconButton } from "../../ui/Controls";
import { MarkdownReply } from "../../shared/markdown/MarkdownReply";
import { PetPortrait } from "../../shared/avatars/PetPortrait";
import { useWorkAction, WorkError } from "../../shared/work/WorkUI";
import { stageChange } from "#shared/work/editableFields";

export const ticketTransferType = "application/x-office-ticket";

interface TicketRowProps {
  item: Ticket;
  members: ReadonlyMap<string, Assignment>;
  byId: ReadonlyMap<number, Ticket>;
  goal: string | undefined;
  draggable: boolean;
  onDrag: (ticket: Ticket | undefined) => void;
  onOpen: (ticket: Ticket) => void;
  onGoal: (id: number | null) => void;
}

export function TicketRow({
  item,
  members,
  byId,
  goal,
  draggable,
  onDrag,
  onOpen,
  onGoal,
}: TicketRowProps) {
  const { t } = useTranslation();
  const question =
    item.status === "consulting"
      ? item.questions?.at(-1)
      : pendingQuestion(item);
  const member = item.agentId ? members.get(item.agentId) : undefined;
  const sender = members.get(ownerReply(item)?.authorId ?? "");

  function startDrag(event: DragEvent<HTMLButtonElement>) {
    if (!draggable) {
      event.preventDefault();

      return;
    }
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData(ticketTransferType, String(item.id));
    onDrag(item);
  }

  return (
    <div className="flex items-center hover:bg-raised focus-within:bg-raised">
      <button
        type="button"
        draggable={draggable}
        onDragStart={startDrag}
        onDragEnd={() => onDrag(undefined)}
        onClick={() => onOpen(item)}
        className="flex min-w-0 flex-1 items-center gap-3 px-3 py-3 text-left focus-visible:-outline-offset-2 @md:px-4"
      >
        <span className="shrink-0 font-mono text-[11px] text-muted">
          TASK-{item.id}
        </span>
        <span className="min-w-0 flex-1 text-sm font-medium">
          <span className="block truncate">{item.title}</span>
          {sender && (
            <span className="mt-1 block truncate text-xs font-normal text-accent">
              {t("jobs.replyFrom", {
                name: sender.agent.name,
              })}
            </span>
          )}
          {item.report?.state === "failed" && (
            <span className="mt-1 block truncate text-xs text-accent">
              {t("jobs.reportFailed")}
            </span>
          )}
          {item.status === "waiting" && (
            <span className="mt-1 block truncate text-xs font-normal text-lilac">
              {t("jobs.waitingFor", {
                tickets: remainingDependencies(item.dependsOn, (id) =>
                  byId.get(id),
                )
                  .map((id) => "TASK-" + id)
                  .join(", "),
              })}
            </span>
          )}
          {question && (
            <span className="mt-1 block truncate text-xs font-normal text-muted">
              {question.isOutput ? (
                [
                  t("jobs.approval"),
                  members.get(question.agentId)?.agent.name,
                  t("jobs.revision", {
                    number: String(outputVersion(item)),
                  }),
                ]
                  .filter(Boolean)
                  .join(" · ")
              ) : (
                <MarkdownReply inline text={question.text} />
              )}
            </span>
          )}
        </span>
        {item.approval && item.status === "done" && (
          <span className="text-xs text-muted">
            {t(item.approval.cancelled ? "jobs.cancelled" : "jobs.approved")}
          </span>
        )}
        {rejected(item) && (
          <span className="text-xs text-coral">{t("jobs.rejected")}</span>
        )}
        {assignedToMe(item) && (
          <span className="flex items-center gap-1.5 rounded-full bg-accent/10 px-2 py-1 text-xs text-accent">
            <UserRound size={13} />
            {t("jobs.me")}
          </span>
        )}
        {member && (
          <span
            className="flex items-center gap-2 text-xs text-muted"
            title={member.agent.name}
          >
            <PetPortrait
              index={member.avatarIndex}
              className="size-6 object-contain"
            />
            <span className="hidden max-w-24 truncate @md:inline">
              {member.agent.name}
            </span>
          </span>
        )}
      </button>
      {goal && (
        <button
          type="button"
          title={goal}
          aria-label={t("jobs.filterGoal", { name: goal })}
          className="mr-3 flex max-w-[30%] shrink-0 items-center gap-1.5 rounded-full bg-accent/10 px-2.5 py-1 text-xs text-accent hover:bg-accent/20"
          onClick={() => onGoal(item.goalId ?? null)}
        >
          <Target size={13} className="shrink-0" />
          <span className="truncate">{goal}</span>
        </button>
      )}
      {item.status === "backlog" &&
        item.agentId &&
        item.agentId !== officeOwnerId && <StartTicket ticket={item} />}
    </div>
  );
}

function StartTicket({ ticket }: { ticket: Ticket }) {
  const { t } = useTranslation();
  const { submit, pending, error } = useWorkAction();

  function start() {
    submit(stageChange(ticket, "todo"));
  }

  return (
    <div className="pr-3 @md:pr-4">
      <IconButton
        label={t("jobs.startTicketLabel", { id: String(ticket.id) })}
        disabled={pending}
        onClick={start}
      >
        <Play />
      </IconButton>
      {error && <WorkError />}
    </div>
  );
}
