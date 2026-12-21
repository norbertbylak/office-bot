import { MarkdownReply } from "../markdown/MarkdownReply";
import { FailureMessage } from "./FailureReason";
import { CheckCheck, ChevronDown, LoaderCircle, RotateCcw } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { Ticket } from "#shared/work/tickets";
import type { Assignment } from "#shared/office/team";
import { revisionOf } from "#shared/work/revision";
import { PetPortrait } from "../avatars/PetPortrait";
import { useWorkAction, WorkError } from "./WorkUI";

interface ReportProps {
  ticket: Ticket;
  disabled?: boolean;
  assignments: readonly Assignment[];
}

export function TicketReport({ ticket, assignments, disabled }: ReportProps) {
  const { t } = useTranslation();
  const { error, pending, submit } = useWorkAction();
  const recipient = assignments.find(
    ({ agent }) => agent.id === ticket.creatorId,
  );
  const report = ticket.report;
  if (!report || !recipient) {
    return null;
  }
  const person = (
    <span className="flex min-w-0 max-w-36 items-center gap-1.5 font-medium">
      <PetPortrait
        index={recipient.avatarIndex}
        className="size-5 object-contain"
      />
      <span className="truncate">{recipient.agent.name}</span>
    </span>
  );
  if (report.state === "sent") {
    return (
      <details className="group rounded-xl bg-lilac/5 px-2.5 py-2 text-xs">
        <summary className="flex cursor-pointer list-none items-center gap-2">
          <CheckCheck size={15} className="shrink-0 text-usage" />
          <span className="shrink-0 text-muted">{t("jobs.reportSent")}</span>
          {person}
          <span className="min-w-0 flex-1 truncate text-muted group-open:invisible">
            <MarkdownReply inline text={report.text} />
          </span>
          <ChevronDown
            size={14}
            className="ml-auto shrink-0 text-muted transition-transform group-open:rotate-180"
          />
        </summary>
        <div className="mt-2 max-h-60 overflow-y-auto">
          <MarkdownReply text={report.text} />
        </div>
      </details>
    );
  }

  const failed = report.state === "failed";
  const progress =
    report.state === "queued" ? "jobs.reportQueued" : "jobs.reporting";

  return (
    <div
      className={`space-y-2 rounded-xl px-3 py-2 text-xs ${failed ? "bg-accent/5" : "bg-raised/50"}`}
    >
      <div className="flex flex-wrap items-center gap-2">
        {!failed && (
          <LoaderCircle size={13} className="motion-safe:animate-spin" />
        )}
        <span className={failed ? "text-accent" : "text-muted"}>
          {t(failed ? "jobs.reportFailed" : progress)}
        </span>
        {person}
        {failed && (
          <button
            type="button"
            disabled={pending || disabled}
            className="ml-auto flex items-center gap-1.5 rounded-lg bg-raised px-2.5 py-1.5 font-medium hover:bg-hover disabled:opacity-50"
            onClick={() =>
              submit({ type: "retryReport", current: revisionOf(ticket) })
            }
          >
            <RotateCcw size={13} />
            {t("jobs.retryReport")}
          </button>
        )}
      </div>
      {failed && (
        <p className="text-muted">
          {report.reason && (
            <>
              <FailureMessage
                reason={report.reason}
                provider={recipient.agent.provider}
              />{" "}
            </>
          )}
          {t("jobs.onlyReport")}
        </p>
      )}
      {error && <WorkError />}
    </div>
  );
}
