import { CornerDownRight, ListChecks } from "lucide-react";
import { useTranslation } from "react-i18next";
import { assignedToMe, type Ticket } from "#shared/work/tickets";
import { remainingDependencies } from "#shared/work/dependencies";
import type { Assignment } from "#shared/office/team";
import { PetPortrait } from "../../../shared/avatars/PetPortrait";
import { stageLabel } from "../../../shared/work/stageLabel";
import { StageMark } from "../../../shared/work/StageMark";
import { TicketReport } from "../../../shared/work/TicketReport";
import type { ChatWorkIndex } from "./chatWork";

interface PlanProps {
  tasks: Ticket[];
  updated: boolean;
  assignments: readonly Assignment[];
  index: ChatWorkIndex;
  onTicket: (ticket: Ticket) => void;
}

function segment(status: string) {
  if (status === "done") {
    return "bg-usage";
  }
  if (status === "running") {
    return "bg-accent";
  }
  if (status === "blocked") {
    return "bg-coral";
  }

  return "bg-line";
}

export function TicketPlan({
  tasks,
  assignments,
  index,
  onTicket,
  updated,
}: PlanProps) {
  const { t } = useTranslation();
  if (!tasks.length) {
    return null;
  }
  const done = tasks.filter((ticket) => ticket.status === "done").length;

  return (
    <section className="overflow-hidden rounded-2xl">
      {updated ? (
        <header className="flex items-center gap-2 border-b border-line/60 px-3.5 py-2.5 text-muted">
          <ListChecks size={16} className="text-accent" />
          {t("work.ticketsUpdated")} · {tasks.length}
        </header>
      ) : (
        tasks.length > 1 && (
          <header className="space-y-2.5 border-b border-line/60 px-3.5 py-3">
            <div className="flex items-center gap-2 font-medium">
              <ListChecks size={16} className="text-accent" />
              {t("jobs.workPlan")}
              <span className="ml-auto text-muted tabular-nums">
                {done} / {tasks.length}
              </span>
            </div>
            <div className="flex gap-1" aria-hidden>
              {tasks.map((ticket) => (
                <span
                  key={ticket.id}
                  className={
                    "h-1 flex-1 rounded-full transition-colors " +
                    segment(ticket.status)
                  }
                />
              ))}
            </div>
          </header>
        )
      )}
      <div className="divide-y divide-line/60">
        {tasks.map((ticket) => {
          const member = assignments.find(
            ({ agent }) => agent.id === ticket.agentId,
          );
          const waiting = remainingDependencies(ticket.dependsOn, index.ticket);
          const parent = ticket.followUpOf;
          const nested = parent || ticket.dependsOn?.length;

          return (
            <div key={ticket.id}>
              <button
                type="button"
                onClick={() => onTicket(ticket)}
                className="flex w-full items-center gap-2 px-3 py-2.5 text-left hover:bg-hover/60 focus-visible:-outline-offset-2"
              >
                {!!nested && (
                  <CornerDownRight size={14} className="shrink-0 text-muted" />
                )}
                <StageMark status={ticket.status} />
                <span className="min-w-0 flex-1">
                  <span
                    className="block truncate text-[13px] font-medium"
                    title={ticket.title}
                  >
                    {ticket.title}
                  </span>
                  <span className="mt-1 block truncate text-[11px] text-muted">
                    <span className="font-mono">TASK-{ticket.id}</span>
                    {" · "}
                    {ticket.status === "waiting"
                      ? t("jobs.waitingFor", {
                          tickets: waiting.map((id) => "TASK-" + id).join(", "),
                        })
                      : stageLabel(
                          t,
                          ticket.status,
                          index.status(ticket.status),
                        )}
                    {parent &&
                      " · " + t("jobs.fromTask", { id: String(parent) })}
                  </span>
                </span>
                {assignedToMe(ticket) && (
                  <span className="text-accent">{t("jobs.me")}</span>
                )}
                {member && (
                  <span
                    className="flex max-w-24 items-center gap-1 text-muted"
                    title={member.agent.name}
                  >
                    <PetPortrait
                      index={member.avatarIndex}
                      className="size-6 shrink-0 object-contain"
                    />
                    <span className="truncate">{member.agent.name}</span>
                  </span>
                )}
              </button>
              {ticket.report && (
                <div className="px-2 pb-2">
                  <TicketReport ticket={ticket} assignments={assignments} />
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
