import { X } from "lucide-react";
import type { KeyboardEvent } from "react";
import { useTranslation } from "react-i18next";
import {
  prices,
  type Decoration,
  type Progress,
  type ProgressCommand,
} from "#shared/office/progress";
import { StarCount } from "../StarCount";
import { DecorationArt } from "./DecorationArt";

interface PreviewProps {
  progress: Progress;
  preview: Decoration;
  busy: boolean;
  error: boolean;
  cancel: () => void;
  submit: (command: ProgressCommand) => Promise<void>;
}

function focusBack(node: HTMLButtonElement | null) {
  node?.focus({ preventScroll: true });
}

export function Preview({
  progress,
  preview,
  busy,
  error,
  cancel,
  submit,
}: PreviewProps) {
  const { t } = useTranslation();
  function closeOnEscape(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key === "Escape") {
      cancel();
    }
  }
  const owned = progress.owned.includes(preview);
  const placed = progress.placed.includes(preview);
  const affordable = progress.balance >= prices[preview];
  const toggle = placed ? "store" : "place";
  const action = owned ? toggle : "buy";

  return (
    <div
      role="group"
      aria-label={t("perks.preview")}
      className="absolute inset-x-3 bottom-5 mx-auto flex w-fit max-w-[95%] flex-wrap items-center justify-center gap-2 @md:gap-3 rounded-2xl border border-line bg-panel/95 p-3 text-sm shadow-xl"
    >
      <span className="hidden @md:block">
        <DecorationArt item={preview} />
      </span>
      <div className="w-full text-center @md:w-48 @md:text-left">
        <h3 className="font-semibold">{t(`perks.items.${preview}`)}</h3>
        <p className="mt-1 text-xs text-muted">
          {t(`perks.details.${preview}`)}
        </p>
        {!owned && !affordable && (
          <p className="mt-1 text-xs text-honey">
            {t("perks.short", {
              left: String(prices[preview] - progress.balance),
            })}
          </p>
        )}
      </div>
      <button
        type="button"
        onKeyDown={closeOnEscape}
        disabled={busy || (!owned && !affordable)}
        className="flex items-center gap-2 rounded-xl bg-hover px-3 py-2 text-sm font-medium hover:bg-line disabled:opacity-50"
        onClick={() => void submit({ type: action, item: preview })}
      >
        {t(`perks.${action}`)}
        {!owned && <StarCount value={prices[preview]} />}
      </button>
      <button
        type="button"
        ref={focusBack}
        onKeyDown={closeOnEscape}
        aria-label={t("perks.cancel")}
        className="rounded-full p-1.5 text-muted hover:bg-hover hover:text-ink"
        onClick={cancel}
      >
        <X size={15} />
      </button>
      {error && (
        <p role="alert" className="text-xs text-coral">
          {t("live.storageError")}
        </p>
      )}
    </div>
  );
}
