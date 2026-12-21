import { officeOwnerId } from "#shared/office/team";
import { canMessageAgent, messageRecipient } from "#shared/work/decision";
import {
  MentionText,
  useMentionText,
} from "../../../shared/mentions/MentionText";
import { useId, type ReactNode } from "react";
import { TicketReport } from "../../../shared/work/TicketReport";
import { ArrowRight, CheckCircle2, CirclePause, UserRound } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { Assignment } from "#shared/office/team";
import { revisionOf } from "#shared/work/revision";
import {
  type TicketQuestion,
  type Ticket,
  type TicketEntry,
} from "#shared/work/tickets";
import { PetPortrait } from "../../../shared/avatars/PetPortrait";
import { MarkdownReply } from "../../../shared/markdown/MarkdownReply";
import { useDraft } from "../../../shared/workspace/drafts";
import { useWorkAction, WorkError } from "../../../shared/work/WorkUI";
import { discussionEntries } from "./discussionEntries";
import { TicketFiles } from "./TicketFiles";
import { TicketComposer } from "./TicketComposer";

interface ActivityProps {
  ticket: Ticket;
  assignments: readonly Assignment[];
}

export function useChoiceLabel() {
  const { t } = useTranslation();

  return (question: TicketQuestion, choice: string) => {
    if (
      question.requestType === "decision" ||
      (question.isOutput && choice === "reject")
    ) {
      return t(choice === "approve" ? "jobs.approve" : "jobs.reject");
    }
    if (!question.isOutput) {
      return choice;
    }

    return t(choice === "approve" ? "jobs.approve" : "jobs.changes");
  };
}

interface ConsultationProps {
  assignments: readonly Assignment[];
  question: TicketQuestion;
}

export function ConsultationNote({ assignments, question }: ConsultationProps) {
  const { t } = useTranslation();
  const consultation = question.consultation;
  if (!consultation?.escalation || consultation.escalation === "takeover") {
    return null;
  }
  const member = assignments.find(
    ({ agent }) => agent.id === consultation.agentId,
  );
  const name = member?.agent.name ?? t("removal.deletedAgent");

  return (
    <div className="space-y-1.5 border-l-2 border-accent/50 pl-3 text-sm">
      <p className="text-xs font-medium text-accent">
        {t(
          consultation.escalation === "uncertain"
            ? "jobs.escalation"
            : "jobs.unavailable",
          { name },
        )}
      </p>
      {consultation.reason && (
        <p className="whitespace-pre-wrap wrap-anywhere">
          {consultation.reason}
        </p>
      )}
    </div>
  );
}

function Entry({
  ticketId,
  entry,
  assignments,
  children,
}: Pick<ActivityProps, "assignments"> & {
  ticketId: number;
  children?: ReactNode;
  entry: TicketEntry | TicketQuestion;
}) {
  const { t, i18n } = useTranslation();
  const find = (id: string) => assignments.find(({ agent }) => agent.id === id);
  const label = useChoiceLabel();
  const question = "reply" in entry ? entry : undefined;
  const activity = "kind" in entry ? entry : undefined;
  const authorId = question?.agentId ?? activity?.authorId;
  const author = authorId && find(authorId);
  const advisor = question?.consultation;
  const date = entry.at ? new Date(entry.at) : undefined;
  const target = activity?.toId && find(activity.toId);
  const targetLabel = target
    ? target.agent.name
    : t(activity?.toId ? "removal.deletedAgent" : "station.unassigned");
  const paused = activity?.kind === "pause" || activity?.kind === "denied";

  return (
    <li className="flex gap-2.5">
      <div className="flex size-8 shrink-0 items-center justify-center rounded-full bg-raised">
        {author ? (
          <PetPortrait
            index={author.avatarIndex}
            className="size-7 object-contain"
          />
        ) : (
          <UserRound size={15} className="text-muted" />
        )}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-1.5 text-xs font-medium">
          {author
            ? author.agent.name
            : t(authorId ? "removal.deletedAgent" : "jobs.me")}
          {(activity?.kind === "handoff" ||
            (activity?.kind === "assignment" && !activity.text)) && (
            <span className="inline-flex items-center gap-1 rounded-full bg-accent/10 px-2 py-0.5 text-accent">
              <ArrowRight size={12} />
              {activity.toId === officeOwnerId ? t("jobs.me") : targetLabel}
            </span>
          )}
          {activity?.kind === "queued" && (
            <span className="text-xs text-accent">
              {t("jobs.queuedMessage")}
            </span>
          )}
          {activity?.kind === "result" && (
            <CheckCircle2 size={14} className="text-usage" />
          )}
          {paused && <CirclePause size={14} className="text-coral" />}
          {date && (
            <time
              dateTime={date.toISOString()}
              title={date.toLocaleString(i18n.language)}
              className="ml-auto text-[11px] font-normal text-muted"
            >
              {date.toLocaleString(i18n.language, {
                day: "numeric",
                month: "short",
                hour: "2-digit",
                minute: "2-digit",
              })}
            </time>
          )}
        </div>
        {entry.text && (
          <div className="mt-1 text-[13px] leading-relaxed wrap-anywhere">
            <MarkdownReply
              text={entry.text}
              mentions={activity?.mentions}
              linkOfficeReferences
            />
          </div>
        )}
        {children}
        {question?.reply && (
          <div className="mt-2 space-y-1 rounded-xl bg-raised p-3 text-[13px]">
            <ConsultationNote question={question} assignments={assignments} />
            <p className="text-xs font-medium text-muted">
              {advisor && !advisor.escalation
                ? (find(advisor.agentId)?.agent.name ??
                  t("removal.deletedAgent"))
                : t("desk.sender")}
            </p>
            {question.reply.choice && (
              <p className="font-medium text-accent wrap-anywhere">
                {label(question, question.reply.choice)}
              </p>
            )}
            {question.reply.files && (
              <TicketFiles owner={ticketId} files={question.reply.files} />
            )}
            {question.reply.comment && (
              <p className="whitespace-pre-wrap wrap-anywhere">
                <MentionText
                  text={question.reply.comment}
                  mentions={question.reply.mentions}
                />
              </p>
            )}
          </div>
        )}
        {paused && (
          <p className="mt-1 text-xs text-accent">
            {activity?.kind === "denied"
              ? t("jobs.handoffDenied", {
                  name: target ? target.agent.name : t("removal.deletedAgent"),
                })
              : t(authorId ? "jobs.handoffLimit" : "jobs.stopped")}
          </p>
        )}
      </div>
    </li>
  );
}

export function TicketDiscussion({
  ticket,
  assignments,
  allowComments,
  dirty = false,
}: ActivityProps & { allowComments?: boolean; dirty?: boolean }) {
  const { t } = useTranslation();
  const entries = discussionEntries(ticket);
  const result = entries.find(
    (entry) => "kind" in entry && entry.kind === "result",
  );
  const receipt = ticket.report && (
    <div className="mt-2">
      <TicketReport
        ticket={ticket}
        assignments={assignments}
        disabled={dirty}
      />
    </div>
  );
  if (!allowComments && !entries.length) {
    return null;
  }

  return (
    <section className="space-y-4 border-t border-line/60 pt-4">
      <h3 className="text-xs font-medium text-muted">
        {t(ticket.approval ? "jobs.feedbackHistory" : "jobs.comments")}
      </h3>
      {allowComments && <AddComment ticket={ticket} dirty={dirty} />}
      {!result && receipt}
      <ol className="space-y-4">
        {entries.map((entry) => (
          <Entry
            key={"kind" in entry ? entry.at : "q" + entry.id}
            ticketId={ticket.id}
            entry={entry}
            assignments={assignments}
          >
            {entry === result && receipt}
          </Entry>
        ))}
      </ol>
    </section>
  );
}

interface CommentProps {
  ticket: Ticket;
  dirty: boolean;
}

function AddComment({ ticket, dirty }: CommentProps) {
  const { t } = useTranslation();
  const {
    value: draft,
    change,
    discard,
  } = useDraft(`comment:${ticket.id}`, () => ({ text: "" }));
  const { text, mentions } = useMentionText(draft.text, draft.mentions);
  const { submit, error, pending } = useWorkAction();
  const hintId = useId();
  const running = ticket.status === "running";
  const available = canMessageAgent(ticket);
  const recipient = available ? messageRecipient(text, mentions) : undefined;
  function messageHint() {
    if (!recipient) {
      return running ? t("jobs.nextTurn") : undefined;
    }
    if (dirty) {
      return t("jobs.saveToSend");
    }
    const name = recipient.name;
    if (running) {
      return t("jobs.queueHint", { name });
    }
    if (ticket.status === "backlog") {
      return t("jobs.startHint", { name });
    }

    return t("jobs.sendTo", { name });
  }
  const hint = messageHint();
  const canSend = !pending && !!text.trim() && !(recipient && dirty);

  function send() {
    if (!canSend) {
      return;
    }
    submit(
      {
        type: "comment",
        recipientId: recipient?.agentId,
        current: revisionOf(ticket),
        position: ticket.activity?.length ?? 0,
        text,
        mentions,
      },
      discard,
    );
  }

  return (
    <div className="space-y-1.5">
      <TicketComposer
        describedBy={hint ? hintId : undefined}
        actionLabel={
          recipient
            ? t(running ? "jobs.queueMessage" : "jobs.messageAgent", {
                name: recipient.name,
              })
            : undefined
        }
        mentions={mentions}
        value={text}
        placeholder={t(available ? "jobs.messageHint" : "jobs.noteHint")}
        pending={pending}
        canSend={canSend}
        onChange={(value, ranges) => change({ text: value, mentions: ranges })}
        onSend={send}
      />
      {hint && (
        <p id={hintId} className="text-xs text-muted">
          {hint}
        </p>
      )}
      {error && <WorkError />}
    </div>
  );
}
