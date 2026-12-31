import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ticketLimits, type TicketDraft } from "#shared/work/tickets";
import { MarkdownReply } from "../../../shared/markdown/MarkdownReply";
import { MentionInput } from "../../../shared/mentions/MentionInput";

interface DescriptionProps {
  draft: Pick<TicketDraft, "description" | "mentions">;
  creating: boolean;
  locked: boolean;
  disabled: boolean;
  onChange: (change: Pick<TicketDraft, "description" | "mentions">) => void;
}

export function TicketDescription({
  draft,
  creating,
  locked,
  disabled,
  onChange,
}: DescriptionProps) {
  const { t } = useTranslation();
  const [editing, setEditing] = useState(creating);

  return (
    <div className="space-y-2">
      {!creating && (
        <h3 className="text-xs font-medium text-muted">
          {t("jobs.description")}
        </h3>
      )}
      {editing && !locked ? (
        <MentionInput
          inline={creating}
          focusOnMount={!creating}
          label={t("jobs.description")}
          mentions={draft.mentions}
          disabled={disabled}
          maxLength={ticketLimits.description}
          value={draft.description}
          onChange={(description, mentions) =>
            onChange({ description, mentions })
          }
          placeholder={t("jobs.describe")}
        />
      ) : (
        <div className="relative rounded text-sm leading-relaxed has-[button:hover]:bg-raised [&_.chat-markdown_a]:relative [&_.chat-markdown_a]:z-10 [&_.chat-markdown_button]:relative [&_.chat-markdown_button]:z-10">
          {draft.description ? (
            <MarkdownReply text={draft.description} mentions={draft.mentions} />
          ) : (
            t("jobs.describe")
          )}
          {!disabled && (
            <button
              type="button"
              className="absolute inset-0 rounded"
              aria-label={t("jobs.editDescription")}
              onClick={() => setEditing(true)}
            />
          )}
        </div>
      )}
    </div>
  );
}
