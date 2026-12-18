import type { ReactNode } from "react";
import { Dialog } from "radix-ui";
import { X } from "lucide-react";
import { useTranslation } from "react-i18next";

interface PreviewDialogProps {
  name: string;
  children: ReactNode;
}

export function PreviewDialogContent({ name, children }: PreviewDialogProps) {
  const { t } = useTranslation();

  return (
    <Dialog.Portal>
      <Dialog.Overlay className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs" />
      <Dialog.Content
        aria-describedby={undefined}
        className="fixed inset-5 z-50 mx-auto flex max-w-5xl flex-col overflow-hidden rounded-3xl border border-line bg-panel shadow-2xl motion-safe:animate-space-in"
      >
        <header className="flex items-center justify-between gap-4 border-b border-line px-5 py-3">
          <Dialog.Title
            className="line-clamp-2 text-sm font-medium wrap-anywhere"
            title={name}
          >
            {name}
          </Dialog.Title>
          <Dialog.Close asChild>
            <button
              type="button"
              aria-label={t("live.close")}
              className="grid size-8 shrink-0 place-items-center rounded-lg text-muted hover:bg-hover hover:text-ink"
            >
              <X size={16} />
            </button>
          </Dialog.Close>
        </header>
        <div className="min-h-0 flex-1 overflow-auto p-7 text-sm leading-relaxed select-text scrollbar-none">
          {children}
        </div>
      </Dialog.Content>
    </Dialog.Portal>
  );
}
