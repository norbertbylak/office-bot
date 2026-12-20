import { ArrowUp } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { Mention, WithMentions } from "#shared/office/mentions";
import { ticketLimits } from "#shared/work/tickets";
import { MentionInput } from "../../../shared/mentions/MentionInput";

interface ComposerProps extends WithMentions {
  value: string;
  placeholder: string;
  pending: boolean;
  canSend: boolean;
  answer?: boolean;
  actionLabel?: string | undefined;
  describedBy?: string | undefined;
  onChange: (value: string, mentions: Mention[]) => void;
  onSend: () => void;
}

export function TicketComposer({
  mentions,
  value,
  placeholder,
  pending,
  canSend,
  answer,
  actionLabel,
  describedBy,
  onChange,
  onSend,
}: ComposerProps) {
  const { t } = useTranslation();
  const action = actionLabel ?? t(answer ? "jobs.answer" : "jobs.addNote");

  return (
    <div className="flex items-end gap-2 rounded-2xl border border-line bg-raised/60 py-2 pr-2 pl-3.5 focus-within:border-accent/60">
      <MentionInput
        mentions={mentions}
        label={t(answer ? "jobs.comment" : "jobs.addNote")}
        describedBy={describedBy}
        value={value}
        placeholder={placeholder}
        maxLength={answer ? ticketLimits.reply : ticketLimits.comment}
        disabled={pending}
        onChange={onChange}
        onSend={onSend}
      />
      <button
        type="button"
        aria-label={action}
        title={action}
        disabled={!canSend}
        onClick={onSend}
        className="grid size-8 shrink-0 place-items-center rounded-full bg-accent text-stage transition-opacity disabled:opacity-30"
      >
        <ArrowUp size={17} />
      </button>
    </div>
  );
}
