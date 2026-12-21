import { MarkdownReply } from "../../../shared/markdown/MarkdownReply";
import { CirclePause, Play } from "lucide-react";
import { useTranslation } from "react-i18next";
import { chatLimits } from "#shared/chat/conversation";
import type { Ticket } from "#shared/work/tickets";
import { FailureMessage } from "../../../shared/work/FailureReason";
import type { WorkProps } from "../../../shared/work/WorkUI";
import {
  appendNotes,
  draftMessage,
  emptyChat,
} from "../../../shared/workspace/chatDraft";
import { useDraftStore } from "../../../shared/workspace/drafts";
import { Button } from "../../../ui/Controls";

interface RecoveryProps extends Pick<
  WorkProps,
  "Review" | "onChat" | "assignments"
> {
  ticket: Ticket;
  disabled: boolean;
  dirty: boolean;
  onClose: () => void;
  onResume: () => void;
}

export function RecoveryNotice({
  ticket,
  assignments,
  Review,
  onChat,
  onClose,
  dirty,
  disabled,
  onResume,
}: RecoveryProps) {
  const { t } = useTranslation();
  const drafts = useDraftStore();
  const { chat, recovery } = ticket;
  const member = assignments.find(({ agent }) => agent.id === ticket.agentId);
  const step = recovery?.lastStep;
  const review = recovery?.review;

  function addNotes(notes: string[]) {
    if (!chat) {
      return false;
    }
    const key = `chat:${chat.thread}` as const;
    const current = drafts.read(key) ?? emptyChat();
    const next = { ...current, text: appendNotes(current.text, notes) };
    if (draftMessage(next).length > chatLimits.message) {
      return false;
    }
    drafts.write(key, next);
    onChat(chat);
    onClose();

    return true;
  }

  return (
    <section className="space-y-3 rounded-2xl border border-accent/20 bg-accent/5 p-4 text-[13px]">
      {recovery && (
        <div className="flex items-start gap-2 font-medium">
          <CirclePause size={16} className="mt-0.5 shrink-0 text-accent" />
          <FailureMessage
            reason={recovery.reason}
            provider={member?.agent.provider}
          />
        </div>
      )}
      {step && (
        <p
          className="line-clamp-2 text-xs leading-relaxed wrap-anywhere"
          title={step.detail}
        >
          <span className="text-muted">{t("jobs.lastAction")} · </span>
          {step.kind === "comment" || step.kind === "summary" ? (
            <MarkdownReply inline text={step.detail} />
          ) : (
            t(`work.${step.kind}`) + " · " + step.detail
          )}
        </p>
      )}
      {review && chat && member && (
        <Review
          address={chat}
          avatarIndex={member.avatarIndex}
          agentName={member.agent.name}
          turnId={review.turnId}
          title={ticket.title}
          summary={review.summary}
          onDraft={addNotes}
        />
      )}
      <div className="flex flex-wrap items-center gap-3">
        <Button tone="primary" disabled={disabled || dirty} onClick={onResume}>
          <Play />
          {t("jobs.resumeTicket")}
        </Button>
        <span className="min-w-32 flex-1 text-xs text-muted">
          {t(dirty ? "jobs.saveToResume" : "jobs.resumeHint")}
        </span>
      </div>
    </section>
  );
}
