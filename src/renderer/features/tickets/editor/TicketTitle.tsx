import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ticketLimits } from "#shared/work/tickets";

interface TitleProps {
  value: string;
  creating: boolean;
  disabled: boolean;
  onChange: (title: string) => void;
}

export function TicketTitle({
  value,
  creating,
  disabled,
  onChange,
}: TitleProps) {
  const { t } = useTranslation();
  const [editing, setEditing] = useState(false);
  const style =
    "w-full min-w-0 text-left text-2xl leading-tight font-semibold tracking-tight wrap-anywhere";
  if (disabled) {
    return <h2 className={style}>{value}</h2>;
  }
  if (!creating && !editing) {
    return (
      <button
        type="button"
        data-sheet-focus
        className={style + " rounded hover:bg-raised"}
        onClick={() => setEditing(true)}
      >
        {value || t("jobs.title")}
      </button>
    );
  }

  return (
    <textarea
      ref={editing ? (element) => element?.focus() : undefined}
      aria-label={t("jobs.title")}
      data-sheet-focus
      required
      rows={1}
      maxLength={ticketLimits.title}
      placeholder={t("jobs.title")}
      className={
        style +
        " field-sizing-content resize-none rounded placeholder:text-muted " +
        (creating ? "px-2 py-1 hover:bg-raised" : "bg-raised")
      }
      value={value}
      onChange={(event) => onChange(event.target.value.replace(/\n/g, " "))}
      onBlur={() => setEditing(false)}
      onKeyDown={(event) => {
        if (event.key === "Enter" && !event.nativeEvent.isComposing) {
          event.preventDefault();
          if (creating) {
            event.currentTarget.form?.requestSubmit();
          } else {
            event.currentTarget.blur();
          }
        }
      }}
    />
  );
}
