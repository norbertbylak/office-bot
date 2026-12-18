import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import {
  ChevronsUpDown,
  FileQuestion,
  MessageSquarePlus,
  Trash2,
} from "lucide-react";
import type { FileChange } from "#shared/chat/review";
import { IconButton } from "../../../ui/Controls";
import { Code } from "./Code";
import { align, type CodeLine, type ReviewNote, type Segment } from "./lines";

interface DiffProps {
  file: FileChange;
  groups: Segment[];
  active: string | undefined;
  split: boolean;
  notes: ReviewNote[];
  onNote: (note: ReviewNote) => void;
}

interface CommentProps {
  note: ReviewNote;
  onNote: DiffProps["onNote"];
  onClose: () => void;
}

function Comment({ note, onNote, onClose }: CommentProps) {
  const { t } = useTranslation();
  const [text, setText] = useState(note.text);
  function save() {
    if (text.trim()) {
      onNote({ ...note, text: text.trim() });
      onClose();
    }
  }

  return (
    <form
      className="mx-5 my-2 rounded-xl border border-accent/50 bg-raised p-2"
      onSubmit={(event) => {
        event.preventDefault();
        save();
      }}
    >
      <textarea
        ref={(input) => {
          input?.focus();
        }}
        value={text}
        maxLength={1500}
        className="block field-sizing-content min-h-14 w-full resize-none px-2 py-1 text-sm outline-none placeholder:text-muted"
        aria-label={t("review.comment")}
        placeholder={t("review.placeholder")}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.stopPropagation();
            onClose();
          } else if (
            (event.metaKey || event.ctrlKey) &&
            event.key === "Enter"
          ) {
            event.preventDefault();
            save();
          }
        }}
      />
      <div className="flex items-center justify-end gap-2 text-xs">
        {note.text && (
          <IconButton
            label={t("review.deleteNote")}
            className="mr-auto"
            onClick={() => {
              onNote({ ...note, text: "" });
              onClose();
            }}
          >
            <Trash2 />
          </IconButton>
        )}
        <button
          type="button"
          className="rounded-md px-3 py-1.5 text-muted hover:bg-hover"
          onClick={onClose}
        >
          {t("review.cancel")}
        </button>
        <button
          type="submit"
          disabled={!text.trim()}
          className="rounded-lg bg-accent px-3 py-1.5 font-medium text-stage disabled:opacity-40"
        >
          {t("review.save")}
        </button>
      </div>
    </form>
  );
}

interface RowProps extends Pick<
  DiffProps,
  "file" | "notes" | "onNote" | "split"
> {
  left?: CodeLine | undefined;
  right?: CodeLine | undefined;
  context: boolean;
  other?: string | undefined;
}

function Row({
  file,
  left,
  right,
  context,
  split,
  notes,
  other,
  onNote,
}: RowProps) {
  const { t } = useTranslation();
  const [editing, setEditing] = useState<ReviewNote["side"]>();
  function cell(
    line: CodeLine | undefined,
    side: ReviewNote["side"],
    paired?: string,
  ) {
    if (!line) {
      return <div className="review-blank" />;
    }
    const removed = side === "before";
    const sign = removed ? "−" : "+";
    const note = notes.find((n) => n.side === side && n.line === line.number);

    return (
      <div className="review-line group" data-kind={context ? "context" : side}>
        <button
          type="button"
          className="review-gutter"
          aria-label={t("review.annotate", {
            number: String(line.number),
            side: t(`review.${side}`),
          })}
          onClick={() => setEditing(side)}
        >
          <MessageSquarePlus
            size={15}
            className={
              note
                ? "text-accent"
                : "opacity-0 group-hover:opacity-100 group-focus-within:opacity-100"
            }
          />
          {split ? (
            <span>{line.number}</span>
          ) : (
            <>
              <span>{left?.number}</span>
              <span>{right?.number}</span>
            </>
          )}
        </button>
        <span className="review-sign">{context ? "" : sign}</span>
        <code>
          <Code path={file.path} text={line.text} other={paired} />
          {line.noNewline && (
            <span className="ml-3 text-xs text-accent select-none">
              {t("review.noNewline")}
            </span>
          )}
        </code>
      </div>
    );
  }
  const attached = notes.filter(
    (n) => n.line === (n.side === "before" ? left : right)?.number,
  );
  const editedLine = editing === "before" ? left : right;

  return (
    <>
      {split ? (
        <div className="grid grid-cols-2">
          {cell(left, "before", context ? undefined : right?.text)}
          {cell(right, "after", context ? undefined : left?.text)}
        </div>
      ) : (
        cell(right ?? left, right ? "after" : "before", other)
      )}
      {attached.map(
        (n) =>
          n.side !== editing && (
            <button
              type="button"
              key={n.side}
              data-side={split ? n.side : undefined}
              onClick={() => setEditing(n.side)}
              className="mx-6 my-1.5 flex max-w-[90%] data-[side=after]:ml-[52%] data-[side]:max-w-[45%] items-start gap-2 rounded-lg border border-accent/20 bg-accent/5 px-3 py-2 text-left text-sm whitespace-pre-wrap wrap-anywhere hover:bg-accent/10"
            >
              <MessageSquarePlus
                className="mt-0.5 shrink-0 text-accent"
                size={15}
              />
              {n.text}
            </button>
          ),
      )}
      {editing && editedLine && (
        <Comment
          note={
            attached.find((n) => n.side === editing) ?? {
              path: file.path,
              side: editing,
              line: editedLine.number,
              text: "",
            }
          }
          onNote={onNote}
          onClose={() => setEditing(undefined)}
        />
      )}
    </>
  );
}

export function DiffView({ file, groups, active, ...options }: DiffProps) {
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState<string[]>([]);

  function rows(group: Segment) {
    const { before, after, context } = group;
    const common = { file, ...options, context };
    const lines: ReactNode[] = [];
    if (!context) {
      const pairs = align(group);
      if (options.split) {
        return pairs.map(({ left, right }) => (
          <Row
            key={left?.number ?? "a" + right?.number}
            {...common}
            left={left}
            right={right}
          />
        ));
      }
      for (const { left, right } of pairs) {
        if (left) {
          lines.push(
            <Row
              key={"b" + left.number}
              {...common}
              left={left}
              other={right?.text}
            />,
          );
        }
      }
      for (const { left, right } of pairs) {
        if (right) {
          lines.push(
            <Row
              key={"a" + right.number}
              {...common}
              right={right}
              other={left?.text}
            />,
          );
        }
      }

      return lines;
    }
    const count = Math.max(before.length, after.length);
    const from = group === groups[0] ? 0 : 4;
    const to = group === groups.at(-1) ? count : count - 4;
    const fold =
      context &&
      to - from > 2 &&
      !expanded.includes(group.key) &&
      !options.notes.some((n) => {
        const start = (n.side === "before" ? before : after)[from]?.number;

        return (
          start !== undefined && n.line >= start && n.line < start + to - from
        );
      });
    for (let i = 0; i < count; i++) {
      if (fold && i === from) {
        lines.push(
          <button
            type="button"
            key="more"
            className="flex w-full items-center gap-2 border-y border-line/50 bg-raised/60 px-6 py-1.5 text-xs text-muted hover:bg-hover hover:text-ink"
            onClick={() => setExpanded([...expanded, group.key])}
          >
            <ChevronsUpDown size={14} />
            {t("review.expand", { count: to - from })}
          </button>,
        );
        i = to - 1;
      } else {
        const left = before[i];
        const right = after[i];
        lines.push(
          <Row
            key={left?.number ?? "a" + right?.number}
            {...common}
            left={left}
            right={right}
          />,
        );
      }
    }

    return lines;
  }

  if (file.unavailable || !groups.length) {
    return (
      <div className="grid h-full place-content-center justify-items-center gap-3 text-sm text-muted">
        <FileQuestion size={30} />
        {t(`review.${file.unavailable ?? "empty"}`)}
      </div>
    );
  }

  return (
    <div className="review-code pb-12">
      {groups.map((group) => (
        <div key={group.key} data-current={active === group.key || undefined}>
          {rows(group)}
        </div>
      ))}
    </div>
  );
}
