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
  ask?: string | undefined;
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
  ask,
  onChange,
  onSend,
}: ComposerProps) {
  const { t } = useTranslation();
  const action = ask ?? t(answer ? "jobs.answer" : "jobs.addNote");

  return (
    <div className="flex items-end gap-2 rounded-2xl border border-line bg-raised/60 py-2 pr-2 pl-3.5 focus-within:border-accent/60">
      <MentionInput
        mentions={mentions}
        label={t(answer ? "jobs.comment" : "jobs.addNote")}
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
        className={`flex h-8 shrink-0 items-center justify-center gap-1 rounded-full bg-accent text-stage transition-opacity disabled:opacity-30 ${ask ? "max-w-1/2 px-3 text-xs font-medium" : "w-8"}`}
      >
        {ask && <span className="truncate">{ask}</span>}
        <ArrowUp size={17} className="shrink-0" />
      </button>
    </div>
  );
}
