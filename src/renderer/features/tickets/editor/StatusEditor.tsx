import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Plus, X } from "lucide-react";
import type { WorkBoard } from "#shared/work/board";
import { ticketLimits, isBuiltInStage } from "#shared/work/tickets";
import {
  Sheet,
  field,
  useWorkAction,
  WorkError,
} from "../../../shared/work/WorkUI";
import { stageLabel } from "../../../shared/work/stageLabel";
import { StageMark } from "../../../shared/work/StageMark";
import { Button, IconButton } from "../../../ui/Controls";

interface StatusProps {
  board: WorkBoard;
  onClose: () => void;
}

export function StatusEditor({ board, onClose }: StatusProps) {
  const { t } = useTranslation();
  const [previous] = useState(board.statuses);
  const [rows, setRows] = useState(() =>
    previous.map(({ id, label }) => ({ id, label: stageLabel(t, id, label) })),
  );
  const { submit, pending, error } = useWorkAction();
  const names = rows.map((row) => row.label.trim().toLowerCase());

  function saveStatuses() {
    const statuses = rows.map((row) => {
      const original = previous.find(({ id }) => id === row.id);

      if (
        original &&
        row.label === stageLabel(t, original.id, original.label)
      ) {
        return original;
      }

      return row;
    });

    submit({ type: "statuses", previous, statuses }, onClose);
  }

  return (
    <Sheet title={t("jobs.settings")} onClose={onClose}>
      <p className="mb-4 text-sm text-muted">{t("jobs.statusHint")}</p>
      <div className="space-y-2">
        {rows.map(({ id, label }) => (
          <div key={id} className="flex items-center gap-3">
            <StageMark status={id} />
            <input
              aria-label={id}
              className={field}
              maxLength={ticketLimits.statusLabel}
              value={label}
              onChange={(event) =>
                setRows(
                  rows.map((row) =>
                    row.id === id ? { id, label: event.target.value } : row,
                  ),
                )
              }
            />
            <IconButton
              label={t("jobs.remove")}
              disabled={
                isBuiltInStage(id) ||
                board.tickets.some((item) => item.status === id)
              }
              onClick={() => setRows(rows.filter((row) => row.id !== id))}
            >
              <X />
            </IconButton>
          </div>
        ))}
      </div>
      {error && <WorkError />}
      <footer className="mt-5 flex justify-between">
        <Button
          disabled={rows.length >= ticketLimits.statuses}
          onClick={() =>
            setRows([...rows, { id: crypto.randomUUID(), label: "" }])
          }
        >
          <Plus />
          {t("jobs.addStatus")}
        </Button>
        <Button
          tone="primary"
          disabled={
            pending ||
            names.includes("") ||
            new Set(names).size !== names.length
          }
          onClick={saveStatuses}
        >
          {t("jobs.save")}
        </Button>
      </footer>
    </Sheet>
  );
}
