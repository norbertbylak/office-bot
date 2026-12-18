import {
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import { useTranslation } from "react-i18next";
import {
  Check,
  CheckCheck,
  ChevronDown,
  ChevronUp,
  Circle,
  Columns2,
  Info,
  MessageSquareText,
  Rows2,
  ArrowUpRight,
  PanelLeft,
} from "lucide-react";
import type { TurnReview, FileChange } from "#shared/chat/review";
import { IconButton, Button } from "../../ui/Controls";
import { Hint } from "../../ui/Hint";
import { DiffView } from "./diff/DiffView";
import { FileList } from "./FileList";
import { feedback, segments, type ReviewNote } from "./diff/lines";
import { folderName } from "../../shared/workspace/workspaceLabel";

interface ReviewDeskProps {
  review: TurnReview;
  inCommit: boolean;
  turnId: string;
  onDraft: (notes: string[]) => boolean;
  onClose: () => void;
}

interface Progress {
  viewed: string[];
  notes: ReviewNote[];
  current?: string;
}

function readProgress(key: string): Progress {
  const saved = localStorage.getItem(key);

  return saved ? (JSON.parse(saved) as Progress) : { viewed: [], notes: [] };
}

function focusDesk(element: HTMLDivElement | null) {
  element?.focus({ preventScroll: true });
}

export function ReviewDesk({
  review,
  inCommit,
  turnId,
  onDraft,
  onClose,
}: ReviewDeskProps) {
  const { t } = useTranslation();
  const key = "review:" + turnId;
  const [progress, setProgress] = useState(() => readProgress(key));
  const { current } = progress;
  const { files } = review;
  const paths = new Set(files.map((item) => item.path));
  const viewed = progress.viewed.filter((path) => paths.has(path));
  const notes = progress.notes.filter((note) => paths.has(note.path));
  const [split, setSplit] = useState(
    () => localStorage.getItem("review-layout") === "split",
  );
  const [sidebar, setSidebar] = useState(true);
  const [draftError, setDraftError] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const pane = useRef<HTMLDivElement>(null);
  const file =
    files.find((item) => item.path === current) ??
    files.reduce((largest, item) =>
      item.added + item.removed > largest.added + largest.removed
        ? item
        : largest,
    );
  const dual = split && file.status === "modified";
  const done = viewed.includes(file.path);
  const groups = useMemo(() => segments(file), [file]);
  const changes = groups.filter((group) => !group.context);
  const count = changes.length;
  const [focus, setFocus] = useState<number>();
  const position = focus === -1 ? count - 1 : (focus ?? 0);
  const active = focus === undefined ? undefined : changes[position]?.key;

  useLayoutEffect(() => {
    const scroll = pane.current;
    const target = scroll?.querySelector<HTMLElement>("[data-current]");
    if (scroll && target) {
      scroll.scrollTop +=
        target.getBoundingClientRect().top -
        scroll.getBoundingClientRect().top -
        72;
    }
  }, [active, file, dual]);

  function update(patch: Partial<Progress>) {
    const next = { ...progress, ...patch };
    setProgress(next);
    setDraftError(false);
    try {
      localStorage.setItem(key, JSON.stringify(next));
      setSaveError(false);
    } catch {
      setSaveError(true);
    }
  }
  function select(next: FileChange) {
    setFocus(undefined);
    update({ current: next.path });
  }
  function toggleViewed() {
    setFocus(undefined);
    if (done) {
      update({ viewed: progress.viewed.filter((path) => path !== file.path) });

      return;
    }
    const index = files.indexOf(file);
    const next = [...files.slice(index + 1), ...files.slice(0, index)].find(
      (item) => !viewed.includes(item.path),
    );
    update({
      viewed: [...progress.viewed, file.path],
      current: next?.path ?? file.path,
    });
  }
  function saveNote(note: ReviewNote) {
    const keep = progress.notes.filter(
      (n) =>
        n.path !== note.path || n.side !== note.side || n.line !== note.line,
    );
    update({ notes: note.text ? [...keep, note] : keep });
  }
  function jump(direction: 1 | -1) {
    const next = position + direction;
    if (next >= 0 && next < count) {
      setFocus(next);

      return;
    }
    const index =
      (files.indexOf(file) + direction + files.length) % files.length;
    update({ current: files[index]!.path });
    setFocus(direction === 1 ? 0 : -1);
  }
  function shortcuts(event: KeyboardEvent) {
    if (
      event.metaKey ||
      event.ctrlKey ||
      event.altKey ||
      event.target instanceof HTMLInputElement ||
      event.target instanceof HTMLTextAreaElement
    ) {
      return;
    }
    switch (event.key.toLowerCase()) {
      case "j":
        jump(1);
        break;
      case "k":
        jump(-1);
        break;
      case "v":
        toggleViewed();
        break;
    }
  }
  function changeLayout() {
    setSplit(!split);
    localStorage.setItem("review-layout", split ? "unified" : "split");
  }
  function addToChat() {
    if (onDraft(feedback(notes, files))) {
      onClose();
    } else {
      setDraftError(true);
    }
  }

  return (
    <div
      role="group"
      aria-label={t("review.title")}
      className="flex min-h-0 flex-1 flex-col focus-visible:outline-none"
      onKeyDownCapture={shortcuts}
      tabIndex={-1}
      ref={focusDesk}
    >
      <div className="flex min-h-0 flex-1">
        {sidebar && (
          <aside className="flex w-[clamp(218px,23vw,310px)] shrink-0 flex-col border-r border-line bg-rail">
            <div className="flex h-12 shrink-0 items-center justify-between px-4 text-[13px] font-medium">
              {t("review.files")} · {files.length}
              <span className="text-xs font-normal text-muted">
                {t("review.progress", {
                  viewed: String(viewed.length),
                  total: String(files.length),
                })}
              </span>
            </div>
            <div className="mx-4 h-1 shrink-0 overflow-hidden rounded-full bg-line">
              <div
                className="h-full bg-review-plus transition-all"
                style={{ width: (viewed.length / files.length) * 100 + "%" }}
              />
            </div>
            <FileList
              files={files}
              selected={file}
              viewed={viewed}
              notes={notes}
              onSelect={select}
            />
            <p className="mt-auto flex items-start gap-2 px-4 py-4 text-xs leading-relaxed text-muted">
              <Info size={14} className="mt-0.5 shrink-0" />
              {t(inCommit ? "review.commitScope" : "review.scope")}
            </p>
          </aside>
        )}
        <div className="flex min-w-0 flex-1 flex-col bg-review-canvas">
          <div className="flex h-13 shrink-0 items-center gap-2 border-b border-line bg-panel px-3">
            <IconButton
              label={t("review.sidebar")}
              aria-pressed={sidebar}
              onClick={() => setSidebar(!sidebar)}
            >
              <PanelLeft />
            </IconButton>
            <div
              className="flex min-w-0 flex-1 items-baseline text-[13px]"
              title={file.path}
            >
              <span className="truncate text-muted">
                {file.path.slice(0, -folderName(file.path).length)}
              </span>
              <strong className="max-w-full shrink-0 truncate font-medium">
                {folderName(file.path)}
              </strong>
            </div>
            {file.status !== "modified" && (
              <span
                className={
                  file.status === "created"
                    ? "text-xs text-review-plus"
                    : "text-xs text-review-minus"
                }
              >
                {t(`review.${file.status}`)}
              </span>
            )}
            {file.status === "modified" && (
              <div className="flex rounded-lg border border-line bg-rail p-0.5">
                <IconButton
                  label={t("review.unified")}
                  aria-pressed={!split}
                  onClick={() => {
                    if (split) {
                      changeLayout();
                    }
                  }}
                  className="h-6 aria-pressed:bg-hover aria-pressed:text-ink"
                >
                  <Rows2 />
                </IconButton>
                <IconButton
                  label={t("review.split")}
                  aria-pressed={split}
                  onClick={() => {
                    if (!split) {
                      changeLayout();
                    }
                  }}
                  className="h-6 aria-pressed:bg-hover aria-pressed:text-ink"
                >
                  <Columns2 />
                </IconButton>
              </div>
            )}
            <Hint label={t("review.toggle")}>
              <button
                type="button"
                aria-pressed={done}
                onClick={toggleViewed}
                className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-line px-2.5 text-xs font-medium hover:bg-raised aria-pressed:border-review-plus/30 aria-pressed:bg-review-plus/10 aria-pressed:text-review-plus"
              >
                {done ? (
                  <Check size={15} />
                ) : (
                  <Circle className="text-muted" size={14} />
                )}
                {t("review.viewed")}
              </button>
            </Hint>
          </div>
          {dual && (
            <div className="grid grid-cols-2 border-b border-line bg-panel text-[11px] text-muted">
              <span className="border-r border-line px-5 py-1.5">
                {t("review.before")}
              </span>
              <span className="px-5 py-1.5">{t("review.after")}</span>
            </div>
          )}
          <div
            ref={pane}
            key={file.path}
            className="review-scroll min-h-0 flex-1 overflow-auto"
          >
            <DiffView
              file={file}
              groups={groups}
              split={dual}
              active={active}
              notes={notes.filter((n) => n.path === file.path)}
              onNote={saveNote}
            />
          </div>
        </div>
      </div>
      <div className="flex h-14 shrink-0 items-center gap-2 border-t border-line px-4">
        <div className="flex items-center gap-1">
          <IconButton label={t("review.previous")} onClick={() => jump(-1)}>
            <ChevronUp />
          </IconButton>
          <IconButton label={t("review.next")} onClick={() => jump(1)}>
            <ChevronDown />
          </IconButton>
          <span className="text-xs text-muted">
            {t("review.changes", {
              count,
              position: String(count ? position + 1 : 0),
            })}
          </span>
        </div>
        <span className="ml-1 hidden gap-1.5 text-xs text-muted min-[1020px]:flex">
          <kbd>K</kbd>
          <kbd>J</kbd>
        </span>
        {viewed.length === files.length && (
          <span className="ml-2 flex items-center gap-1 text-xs text-review-plus">
            <CheckCheck size={16} />
            {t("review.complete")}
          </span>
        )}
        <div className="ml-auto flex min-w-0 items-center gap-3">
          {saveError && (
            <p role="alert" className="text-xs text-coral">
              {t("review.saveError")}
            </p>
          )}
          {draftError && (
            <p role="alert" className="text-xs text-coral">
              {t("review.draftError")}
            </p>
          )}
          {!notes.length && (
            <span className="flex items-center gap-2 text-xs text-muted">
              <MessageSquareText size={15} />
              {t("review.tip")}
            </span>
          )}
          {!!notes.length && (
            <>
              <span className="inline-flex items-center gap-2 text-xs text-accent">
                <MessageSquareText size={15} />
                {t("review.notes", { count: notes.length })}
              </span>
              <Button tone="primary" onClick={addToChat}>
                {t("review.add")}
                <ArrowUpRight />
              </Button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
