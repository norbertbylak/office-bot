import { Trash2 } from "lucide-react";
import { AlertDialog } from "radix-ui";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "./Controls";

export type DeleteResult = "removed" | "busy" | "activeFlow";

interface DeleteButtonProps {
  name: string;
  label: string;
  description: string;
  disabled?: boolean;
  blockedReason?: string | undefined;
  onConfirm: () => Promise<DeleteResult>;
}

export function DeleteButton({
  name,
  label,
  description,
  disabled,
  blockedReason,
  onConfirm,
}: DeleteButtonProps) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  function toggle(next: boolean) {
    if (pending) {
      return;
    }
    setOpen(next);
    setError("");
  }

  async function confirm() {
    setPending(true);
    setError("");
    try {
      const result = await onConfirm();
      if (result === "removed") {
        setOpen(false);
      } else {
        setError(t(`removal.${result}`));
      }
    } catch {
      setError(t("live.storageError"));
    } finally {
      setPending(false);
    }
  }

  return (
    <AlertDialog.Root open={open} onOpenChange={toggle}>
      <AlertDialog.Trigger asChild>
        <button
          type="button"
          aria-label={label}
          title={label}
          disabled={disabled}
          className="grid size-8 shrink-0 place-items-center rounded-lg text-muted transition-colors hover:bg-coral/10 hover:text-coral focus-visible:text-coral"
        >
          <Trash2 size={15} />
        </button>
      </AlertDialog.Trigger>
      <AlertDialog.Portal>
        <AlertDialog.Overlay className="fixed inset-0 z-[60] bg-black/55 backdrop-blur-xs" />
        <AlertDialog.Content className="fixed top-1/2 left-1/2 z-[61] w-[min(400px,92vw)] -translate-1/2 rounded-2xl border border-line bg-panel p-5 text-ink shadow-2xl">
          <div className="flex items-center gap-3">
            <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-coral/10 text-coral">
              <Trash2 size={18} />
            </span>
            <AlertDialog.Title className="text-base font-semibold wrap-anywhere">
              {t("removal.question", { name })}
            </AlertDialog.Title>
          </div>
          <AlertDialog.Description className="my-4 text-sm leading-relaxed text-muted">
            {blockedReason ?? description}
          </AlertDialog.Description>
          {error && (
            <p role="alert" className="mb-4 text-sm text-coral">
              {error}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <AlertDialog.Cancel asChild>
              <Button disabled={pending}>{t("station.cancel")}</Button>
            </AlertDialog.Cancel>
            <button
              type="button"
              className="rounded-lg bg-coral px-3 text-[13px] font-semibold text-panel hover:brightness-110 disabled:opacity-50"
              disabled={pending || Boolean(blockedReason)}
              onClick={() => void confirm()}
            >
              {t("removal.confirm")}
            </button>
          </div>
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
