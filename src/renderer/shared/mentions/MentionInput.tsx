import { UserRound } from "lucide-react";
import { officeOwnerId } from "#shared/office/team";
import {
  useCallback,
  useContext,
  useId,
  useImperativeHandle,
  useRef,
  useState,
} from "react";
import { useTranslation } from "react-i18next";
import { Popover } from "radix-ui";
import type { Agent } from "#shared/office/team";
import {
  editMentions,
  type Mention,
  type WithMentions,
} from "#shared/office/mentions";
import { MentionOffice } from "./MentionText";
import { PetPortrait } from "../avatars/PetPortrait";

interface MentionProps extends WithMentions {
  inputRef?: React.RefObject<HTMLTextAreaElement | null>;
  chat?: boolean;
  className?: string;
  label: string;
  describedBy?: string | undefined;
  placeholder: string;
  value: string;
  maxLength: number;
  disabled: boolean;
  onChange: (value: string, mentions: Mention[]) => void;
  inline?: boolean;
  focusOnMount?: boolean;
  onSend?: () => void;
}

export function MentionInput({
  mentions,
  chat,
  className,
  inputRef,
  label,
  describedBy,
  placeholder,
  value,
  maxLength,
  disabled,
  onChange,
  inline,
  focusOnMount,
  onSend,
}: MentionProps) {
  const { t } = useTranslation();
  const { assignments } = useContext(MentionOffice);
  const field = useRef<HTMLTextAreaElement>(null);
  useImperativeHandle(inputRef, () => field.current!, []);
  const attachField = useCallback(
    (element: HTMLTextAreaElement | null) => {
      field.current = element;
      if (focusOnMount) {
        element?.focus();
      }
    },
    [focusOnMount],
  );
  const listId = useId();
  const [caret, setCaret] = useState<number | null>(null);
  const [index, setIndex] = useState(0);
  const token =
    caret === null
      ? undefined
      : value
          .slice(0, caret)
          .match(/(?:^|[^\p{L}\p{N}_@])@([\p{L}\p{M}\d_-]*)$/u)?.[1];
  const options =
    token === undefined
      ? []
      : [
          ...assignments,
          {
            agent: {
              id: officeOwnerId,
              name: "Me",
              jobTitle: t("jobs.officeOwner"),
            },
            avatarIndex: null,
          },
        ].filter(
          ({ agent }) =>
            value.length - token.length + agent.name.length <= maxLength &&
            agent.name.toLowerCase().includes(token.toLowerCase()),
        );
  const open = token !== undefined && !disabled;
  const active = open ? (options[index] ?? options[0]) : undefined;

  function pick({ name, id }: Agent) {
    const input = field.current;
    if (!input || caret === null || token === undefined) {
      return;
    }
    const space =
      value.length - token.length + name.length < maxLength &&
      !value[caret]?.match(/\s/u);
    const insert = name + (space ? " " : "");
    const start = caret - token.length - 1;
    input.setRangeText("@" + insert, start, caret, "end");
    const updated = editMentions(
      value,
      input.value,
      input.selectionStart,
      mentions,
    ).filter((item) => item.start !== start);
    updated.push({ start, agentId: id, name });
    onChange(
      input.value,
      updated.sort((a, b) => a.start - b.start),
    );
    setCaret(null);
    input.focus();
  }

  return (
    <Popover.Root
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          setCaret(null);
        }
      }}
    >
      <Popover.Anchor asChild>
        <textarea
          ref={attachField}
          aria-label={label}
          aria-describedby={describedBy}
          aria-autocomplete="list"
          aria-controls={open ? listId : undefined}
          aria-activedescendant={active ? listId + active.agent.id : undefined}
          rows={onSend || chat ? 1 : 3}
          disabled={!chat && disabled}
          readOnly={chat && disabled}
          maxLength={maxLength}
          value={value}
          onChange={({ currentTarget }) => {
            setIndex(0);
            setCaret(currentTarget.selectionStart);
            onChange(
              currentTarget.value,
              editMentions(
                value,
                currentTarget.value,
                currentTarget.selectionStart,
                mentions,
              ),
            );
          }}
          onClick={() => setCaret(null)}
          onBlur={() => setCaret(null)}
          onKeyDown={(event) => {
            if (
              event.nativeEvent.isComposing ||
              event.nativeEvent.keyCode === 229
            ) {
              return;
            }
            if (
              active &&
              (event.key === "ArrowUp" || event.key === "ArrowDown")
            ) {
              event.preventDefault();
              const delta = event.key === "ArrowDown" ? 1 : -1;
              const next = (index + delta + options.length) % options.length;
              setIndex(next);
              document
                .getElementById(listId + options[next]!.agent.id)
                ?.scrollIntoView({ block: "nearest" });
            } else if (
              active &&
              !event.shiftKey &&
              (event.key === "Enter" || event.key === "Tab")
            ) {
              event.preventDefault();
              pick(active.agent);
            } else if (chat && event.key === "Enter" && !event.shiftKey) {
              event.preventDefault();
              if (!event.repeat) {
                event.currentTarget.form?.requestSubmit();
              }
            } else if (
              event.key === "Enter" &&
              (event.metaKey || event.ctrlKey) &&
              onSend
            ) {
              event.preventDefault();
              onSend();
            } else if (
              [
                "ArrowLeft",
                "ArrowRight",
                "ArrowUp",
                "ArrowDown",
                "Home",
                "End",
                "Escape",
              ].includes(event.key)
            ) {
              setCaret(null);
            }
          }}
          placeholder={placeholder}
          className={
            className ??
            "field-sizing-content min-w-0 flex-1 resize-none text-sm leading-relaxed placeholder:text-muted " +
              (onSend ? "max-h-32 py-1 " : "min-h-24 w-full ") +
              (inline
                ? "rounded px-2 py-1 hover:bg-raised"
                : "focus-visible:outline-none")
          }
        />
      </Popover.Anchor>
      <Popover.Portal>
        <Popover.Content
          align="start"
          side={onSend || chat ? "top" : "bottom"}
          sideOffset={6}
          collisionPadding={14}
          onOpenAutoFocus={(event) => event.preventDefault()}
          onCloseAutoFocus={(event) => event.preventDefault()}
          className="z-50 w-64 rounded-2xl border border-line bg-panel p-1.5 text-ink shadow-xl"
        >
          <div
            role="listbox"
            id={listId}
            aria-label={label}
            className="max-h-48 overflow-y-auto scrollbar-none"
          >
            {!options.length && (
              <p className="px-3 py-2 text-xs text-muted">
                {t("jobs.noMention")}
              </p>
            )}
            {options.map(({ agent, avatarIndex }) => (
              <button
                key={agent.id}
                type="button"
                role="option"
                id={listId + agent.id}
                tabIndex={-1}
                aria-selected={active?.agent.id === agent.id}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => pick(agent)}
                className="flex w-full items-center gap-2 rounded-xl p-2 text-left hover:bg-hover aria-selected:bg-accent/15"
              >
                {avatarIndex === null ? (
                  <UserRound className="size-8 p-1" />
                ) : (
                  <PetPortrait
                    index={avatarIndex}
                    className="size-8 object-contain"
                  />
                )}
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium">
                    {agent.id === officeOwnerId ? "@Me" : agent.name}
                  </span>
                  <span className="block truncate text-xs text-muted">
                    {agent.jobTitle}
                  </span>
                </span>
              </button>
            ))}
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
