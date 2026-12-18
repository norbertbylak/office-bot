import { AlertDialog } from "radix-ui";
import { useTranslation } from "react-i18next";
import { Button } from "../../../ui/Controls";

interface DecisionProps {
  action: string;
  operation: string;
  consequence?: string | undefined;
  disabled: boolean;
  onConfirm: () => void;
}

export function DecisionButton({
  action,
  operation,
  consequence,
  disabled,
  onConfirm,
}: DecisionProps) {
  const { t } = useTranslation();

  return (
    <AlertDialog.Root>
      <AlertDialog.Trigger asChild>
        <Button disabled={disabled}>{action}</Button>
      </AlertDialog.Trigger>
      <AlertDialog.Portal>
        <AlertDialog.Overlay className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs" />
        <AlertDialog.Content className="fixed top-1/2 left-1/2 z-50 flex max-h-[85vh] w-[min(90vw,32rem)] -translate-1/2 -translate-y-1/2 flex-col gap-4 rounded-2xl border border-line bg-panel p-5 text-ink shadow-xl">
          <AlertDialog.Title className="font-semibold">
            {action}
          </AlertDialog.Title>
          <AlertDialog.Description className="overflow-auto text-sm whitespace-pre-wrap wrap-anywhere">
            {operation}
          </AlertDialog.Description>
          {consequence && <p className="text-sm text-muted">{consequence}</p>}
          <div className="flex justify-end gap-2">
            <AlertDialog.Cancel asChild>
              <Button>{t("station.cancel")}</Button>
            </AlertDialog.Cancel>
            <AlertDialog.Action asChild>
              <Button tone="primary" disabled={disabled} onClick={onConfirm}>
                {action}
              </Button>
            </AlertDialog.Action>
          </div>
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
