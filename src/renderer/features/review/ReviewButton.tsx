import { useState } from "react";
import { Dialog } from "radix-ui";
import {
  ChevronRight,
  ChevronDown,
  FileDiff,
  FolderGit2,
  AlertTriangle,
  X,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { summarize, type TurnReview } from "#shared/chat/review";
import type { ReviewEntryProps } from "../../shared/workspace/ReviewEntry";
import { IconButton } from "../../ui/Controls";
import { PetPortrait } from "../../shared/avatars/PetPortrait";
import { Stats } from "./FileList";
import { ReviewDesk } from "./ReviewDesk";
import "./review.css";

export function ReviewButton({
  address,
  agentName,
  avatarIndex,
  turnId,
  title,
  summary,
  onDraft,
}: ReviewEntryProps) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [review, setReview] = useState<TurnReview>();
  const [error, setError] = useState(false);
  const [scope, setScope] = useState("");
  const commit = review?.commits?.find(({ id }) => id === scope);
  const selection =
    review && commit
      ? {
          files: review.files.filter(({ path }) => commit.paths.includes(path)),
          partial: commit.partial,
        }
      : review;
  const stats = selection && commit ? summarize(selection) : summary;

  function show(next: boolean) {
    setOpen(next);
    if (next && !review) {
      setError(false);
      void window.officeBot
        .review(address, turnId)
        .then(setReview)
        .catch(() => setError(true));
    }
  }

  return (
    <Dialog.Root open={open} onOpenChange={show}>
      <Dialog.Trigger asChild>
        <button
          type="button"
          className="group flex w-full items-center gap-3 rounded-xl border border-line bg-raised/50 p-3 text-left hover:border-accent/40 hover:bg-raised"
        >
          <span className="grid size-9 shrink-0 place-items-center rounded-lg border border-accent/15 bg-accent/10 text-accent">
            <FileDiff size={19} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[13px] font-medium">
              {t("review.open")}
            </span>
            <span className="flex flex-wrap items-center gap-2 text-xs text-muted">
              {t("review.folder")} · {summary.files}
              <Stats {...summary} />
              {summary.partial && (
                <AlertTriangle size={13} className="text-accent" />
              )}
            </span>
          </span>
          <ChevronRight
            className="shrink-0 text-muted transition-transform group-hover:translate-x-0.5"
            size={16}
          />
        </button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/60 backdrop-blur-sm" />
        <Dialog.Content
          className="review-desk fixed inset-3 z-50 flex flex-col overflow-hidden rounded-[20px] border border-line bg-panel shadow-2xl focus:outline-none lg:inset-6"
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            (event.currentTarget as HTMLElement).focus();
          }}
          onEscapeKeyDown={(event) => {
            if (document.activeElement instanceof HTMLTextAreaElement) {
              event.preventDefault();
            }
          }}
        >
          <div className="flex h-16 shrink-0 items-center gap-3 border-b border-line px-5">
            <PetPortrait
              index={avatarIndex}
              className="size-9 shrink-0 object-contain"
            />
            <div className="min-w-0 flex-1">
              <Dialog.Title className="flex items-center gap-2 text-[15px] font-semibold">
                {t("review.title")}
                <Stats {...stats} />
              </Dialog.Title>
              <Dialog.Description
                className="truncate text-xs text-muted"
                title={title}
              >
                {agentName} · {title || t("review.files")}
              </Dialog.Description>
            </div>
            {!!review?.commits?.length && (
              <label className="relative flex items-center text-xs">
                <FolderGit2
                  size={15}
                  className="pointer-events-none absolute left-2.5 text-muted"
                />
                <select
                  aria-label={t("review.scopePicker")}
                  value={scope}
                  onChange={(event) => setScope(event.target.value)}
                  className="h-8 cursor-pointer appearance-none rounded-lg border border-line bg-panel pr-8 pl-8 hover:bg-raised focus-visible:outline-2 focus-visible:outline-accent"
                >
                  <option value="">
                    {t("review.folder")} · {summary.files}
                  </option>
                  {review.commits.map(({ id, paths }) => (
                    <option key={id} value={id}>
                      Commit {id.slice(0, 7)} · {paths.length}
                    </option>
                  ))}
                </select>
                <ChevronDown
                  size={14}
                  className="pointer-events-none absolute right-2 text-muted"
                />
              </label>
            )}
            <IconButton
              label={t("review.close")}
              onClick={() => setOpen(false)}
            >
              <X />
            </IconButton>
          </div>
          {stats.partial && (
            <p className="flex items-center gap-2 border-b border-line bg-accent/5 px-5 py-2 text-xs text-accent">
              <AlertTriangle size={14} />
              {t(commit ? "review.commitPartial" : "review.partial")}
            </p>
          )}
          {error && (
            <p role="alert" className="m-auto text-sm text-coral">
              {t("review.error")}
            </p>
          )}
          {!error && !review && (
            <p className="m-auto text-sm text-muted">{t("live.loading")}</p>
          )}
          {selection && selection.files.length > 0 && (
            <ReviewDesk
              key={scope}
              inCommit={!!commit}
              review={selection}
              turnId={turnId}
              onDraft={onDraft}
              onClose={() => setOpen(false)}
            />
          )}
          {review && !review.files.length && (
            <p className="m-auto text-sm text-muted">{t("review.none")}</p>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
