import { MarkdownReply } from "../../shared/markdown/MarkdownReply";
import { useTranslation } from "react-i18next";
import {
  ArrowRight,
  Terminal,
  GitBranch,
  CalendarClock,
  ChevronDown,
  History,
  Pause,
  Pencil,
  Play,
  Power,
  Square,
  Stamp,
  Ticket as TicketIcon,
} from "lucide-react";
import { revisionOf } from "#shared/work/revision";
import type { Ticket } from "#shared/work/tickets";
import {
  conditions,
  isActive,
  type Run,
  type Workflow,
} from "#shared/work/workflows";
import { scheduleLabel } from "../../shared/work/scheduleLabel";
import { Button, IconButton } from "../../ui/Controls";
import { PetPortrait } from "../../shared/avatars/PetPortrait";
import {
  useWorkAction,
  WorkError,
  type WorkProps,
} from "../../shared/work/WorkUI";
import { workspaceLabel } from "../../shared/workspace/workspaceLabel";

interface CardProps extends Pick<WorkProps, "assignments" | "onChat"> {
  flow: Workflow;
  runs: Run[];
  tickets: Ticket[];
  onTicket: (ticket: Ticket) => void;
  onEdit: () => void;
}

export function WorkflowCard({
  flow,
  runs,
  tickets,
  onTicket,
  assignments,
  onEdit,
  onChat,
}: CardProps) {
  const { t, i18n } = useTranslation();
  const { submit, error, pending } = useWorkAction();
  const last = runs[0];
  const active = last && isActive(last);
  const ticket =
    last?.status === "waiting"
      ? tickets.find((item) => item.id === last.ticketId)
      : undefined;
  const revisionLabel = t(
    ticket?.status === "blocked" ? "jobs.revisionBlocked" : "jobs.revising",
  );
  const revisionStatus =
    ticket && ticket.status !== "question" ? revisionLabel : null;
  const date = new Intl.DateTimeFormat(i18n.language, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  const needsOwner = flow.steps.some((step) => !step.agentId);
  const enabled = flow.next !== null;
  const paused = !enabled && flow.schedule !== "manual";

  return (
    <article className="overflow-hidden rounded-2xl border border-line/80 bg-panel">
      <div className="space-y-4 p-4 @lg:p-5">
        <header className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0 space-y-1.5">
            <h2 className="flex items-center gap-2 text-base font-semibold wrap-anywhere">
              {enabled && (
                <span
                  className="size-2 shrink-0 rounded-full bg-usage"
                  title={t("jobs.active")}
                />
              )}
              {flow.name}
            </h2>
            <p className="flex flex-wrap items-center gap-1.5 text-xs text-muted">
              <CalendarClock size={14} />
              {scheduleLabel(flow, t)}
              {paused && (
                <span className="rounded-md bg-hover px-1.5 py-0.5">
                  {t("jobs.paused")}
                </span>
              )}
              {flow.next && (
                <span>
                  · {t("jobs.next", { date: date.format(flow.next) })}
                </span>
              )}
            </p>
          </div>
          <div className="flex items-center gap-1">
            <IconButton
              label={t("jobs.edit")}
              disabled={active || pending}
              onClick={onEdit}
            >
              <Pencil />
            </IconButton>
            {flow.needsReview ? (
              <Button tone="primary" onClick={onEdit} disabled={pending}>
                {t("jobs.scriptReview")}
              </Button>
            ) : (
              flow.schedule !== "manual" && (
                <IconButton
                  label={t(enabled ? "jobs.pause" : "jobs.resume")}
                  disabled={pending || needsOwner}
                  onClick={() =>
                    submit({
                      type: enabled ? "pause" : "resume",
                      current: revisionOf(flow),
                    })
                  }
                >
                  {enabled ? <Pause /> : <Power />}
                </IconButton>
              )
            )}
            {!flow.needsReview &&
              (active && last ? (
                <Button
                  disabled={pending}
                  onClick={() => submit({ type: "cancel", runId: last.id })}
                >
                  <Square />
                  {t("live.stop")}
                </Button>
              ) : (
                <Button
                  disabled={pending || needsOwner}
                  onClick={() =>
                    submit({ type: "run", current: revisionOf(flow) })
                  }
                >
                  <Play />
                  {t("jobs.run")}
                </Button>
              ))}
          </div>
        </header>
        <div className="flex flex-wrap items-center gap-2">
          {flow.steps.map((step, index) => {
            const local = step.kind === "script" || step.kind === "condition";
            const StepIcon = step.kind === "script" ? Terminal : GitBranch;
            const condition = conditions.find((key) => key === step.prompt);
            const description =
              step.kind === "condition" && condition
                ? t(`jobs.${condition}`)
                : step.prompt;
            const member = assignments.find(
              ({ agent }) => agent.id === step.agentId,
            );
            if (!member) {
              return (
                <button
                  key={flow.id + "-" + String(index + 1)}
                  type="button"
                  className="rounded-xl border border-dashed border-accent/50 px-3 py-2 text-sm text-accent hover:bg-raised"
                  onClick={onEdit}
                >
                  {t("jobs.step", { number: String(index + 1) })} ·{" "}
                  {t("station.unassigned")}
                </button>
              );
            }

            return (
              <div
                key={flow.id + "-" + String(index + 1)}
                className="flex min-w-0 items-center gap-2"
              >
                {index > 0 && (
                  <ArrowRight size={14} className="shrink-0 text-muted" />
                )}
                <details
                  className="group/step min-w-0 max-w-64 rounded-xl border border-line/70 bg-raised/70 px-3 py-2 hover:border-muted/60 aria-current:border-accent/60"
                  aria-current={
                    active && last?.index === index ? "step" : undefined
                  }
                >
                  <summary className="flex list-none items-center gap-2">
                    {local ? (
                      <StepIcon size={18} className="text-accent" />
                    ) : (
                      <PetPortrait
                        index={member.avatarIndex}
                        className="size-7 shrink-0 object-contain"
                      />
                    )}
                    <div className="min-w-0 text-xs">
                      <p className="max-w-40 truncate font-medium">
                        {local
                          ? t(
                              step.kind === "script"
                                ? "jobs.scriptStep"
                                : "jobs.conditionStep",
                            )
                          : member.agent.name}
                      </p>
                      <p className="max-w-40 truncate text-muted group-open/step:hidden">
                        {description}
                      </p>
                      <p className="hidden max-w-40 truncate text-muted group-open/step:block">
                        {workspaceLabel(step, t)}
                      </p>
                    </div>
                    {step.approval && (
                      <Stamp
                        size={15}
                        className="shrink-0 text-accent"
                        aria-label={t("jobs.gate")}
                      />
                    )}
                    <ChevronDown
                      size={13}
                      className="shrink-0 text-muted group-open/step:rotate-180"
                    />
                  </summary>
                  <p className="mt-2 border-t border-line pt-2 text-xs leading-relaxed whitespace-pre-wrap wrap-anywhere">
                    {description}
                  </p>
                  {step.approval && (
                    <p className="mt-2 text-xs text-accent">{t("jobs.gate")}</p>
                  )}
                </details>
              </div>
            );
          })}
        </div>
        {ticket && (
          <Button onClick={() => onTicket(ticket)}>
            <TicketIcon />
            TASK-{ticket.id} · {revisionStatus ?? t("jobs.review")}
          </Button>
        )}
        {error && <WorkError />}
      </div>
      <details className="group border-t border-line/50 text-xs">
        <summary className="flex list-none items-center gap-2 px-5 py-3 text-muted hover:text-ink">
          <History size={14} />
          {t("jobs.history")}
          {last && (
            <span className="ml-auto text-ink">
              {revisionStatus ?? t(`jobs.${last.status}`)}
            </span>
          )}
          <ChevronDown size={14} className="group-open:rotate-180" />
        </summary>
        <div className="max-h-64 divide-y divide-line/50 overflow-y-auto bg-stage/50 px-5 scrollbar-none">
          {!last && <p className="py-3 text-muted">{t("jobs.noHistory")}</p>}
          {runs.map((run) => (
            <div key={run.id} className="space-y-2 py-3">
              <p className="text-muted">
                {date.format(run.started)} · {t(`jobs.${run.trigger}`)} ·{" "}
                {t(`jobs.${run.status}`)}
              </p>
              {run.scriptError && (
                <p className="text-coral">
                  {t(`jobs.${run.scriptError}Error`)}
                  {run.exitCode && " · " + run.exitCode}
                </p>
              )}
              {run.summary && (
                <p className="line-clamp-3 leading-relaxed whitespace-pre-wrap wrap-anywhere">
                  <MarkdownReply inline text={run.summary} />
                </p>
              )}
              <div className="flex flex-wrap gap-2">
                {run.chats.map(
                  (chat, index) =>
                    assignments.some(
                      ({ agent }) => agent.id === chat.agentId,
                    ) && (
                      <button
                        type="button"
                        key={chat.thread}
                        className="text-accent hover:underline"
                        onClick={() => onChat(chat)}
                      >
                        {t("jobs.step", {
                          number: String((chat.stepIndex ?? index) + 1),
                        })}{" "}
                        ·{" "}
                        {
                          assignments.find(
                            ({ agent }) => agent.id === chat.agentId,
                          )?.agent.name
                        }{" "}
                        ↗
                      </button>
                    ),
                )}
              </div>
            </div>
          ))}
        </div>
      </details>
    </article>
  );
}
