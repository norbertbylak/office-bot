import { useState } from "react";
import { useTranslation } from "react-i18next";
import { FolderLock, Trash2 } from "lucide-react";
import type {
  AccessDecision,
  AccessRequest,
  Locations,
} from "#shared/workspace/locations";
import { Button } from "../../../ui/Controls";
import { folderName } from "../../../shared/workspace/workspaceLabel";

interface AccessCardProps {
  request: AccessRequest;
  name: string;
  onChange: (next: Locations) => void;
}

export function AccessCard({ request, name, onChange }: AccessCardProps) {
  const { t } = useTranslation();
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  async function decide(decision: AccessDecision) {
    setPending(true);
    try {
      onChange(await window.officeBot.decideAccess(request.id, decision));
    } catch {
      setPending(false);
      setFailed(true);
    }
  }

  const heading = request.confirmation
    ? t(`confirmation.${request.confirmation}`)
    : t("access.officeAction");
  const confirming = request.operation === "officeAction";
  const deleting = request.operation === "deleteTickets";
  if (deleting) {
    return (
      <section className="space-y-3 rounded-2xl border border-line bg-raised/60 p-3.5">
        <h3 className="flex items-center gap-2 font-medium">
          <Trash2 size={16} className="text-coral" />
          {t("access.deleteTickets")}
        </h3>
        <ul className="max-h-44 divide-y divide-line overflow-y-auto text-[13px]">
          {request.question.split("\n").map((row) => (
            <li key={row} className="py-1.5 wrap-anywhere">
              {row}
            </li>
          ))}
        </ul>
        <p className="text-xs text-muted">{t("access.deleteWarning")}</p>
        <div className="flex justify-end gap-2">
          <Button disabled={pending} onClick={() => void decide("deny")}>
            {t("station.cancel")}
          </Button>
          <Button
            className="border border-coral/40 text-coral hover:bg-coral/10"
            disabled={pending}
            onClick={() => void decide("once")}
          >
            {t("access.deleteConfirm")}
          </Button>
        </div>
        {failed && (
          <p role="alert" className="text-xs text-coral">
            {t("live.ticketConflict")}
          </p>
        )}
      </section>
    );
  }

  return (
    <section className="space-y-3 rounded-2xl border border-line bg-raised/60 p-3.5">
      <div className="flex items-start gap-3">
        <span className="rounded-xl bg-accent/10 p-2 text-accent">
          <FolderLock size={19} />
        </span>
        <div className="min-w-0">
          <h3 className="font-medium wrap-anywhere">
            {confirming
              ? heading
              : t(request.temporary ? "access.request" : "access.grant", {
                  name,
                })}
          </h3>
          <p title={request.project} className="truncate text-xs text-muted">
            {confirming && name}
            {!confirming &&
              request.operation &&
              t(`access.${request.operation}`)}
            {!request.operation &&
              folderName(request.project) +
                " · " +
                t(`access.${request.level}`)}
          </p>
        </div>
      </div>
      <p className="max-h-36 overflow-y-auto text-[13px] leading-relaxed whitespace-pre-wrap wrap-anywhere text-muted">
        {request.question}
      </p>
      <div className="flex flex-wrap gap-1.5">
        {request.temporary && (
          <Button
            tone="primary"
            disabled={pending}
            onClick={() => void decide("once")}
          >
            {t(confirming ? "access.confirmAction" : "access.once")}
          </Button>
        )}
        {!request.operation && (
          <Button
            tone={request.temporary ? "neutral" : "primary"}
            disabled={pending}
            onClick={() => void decide("always")}
          >
            {t("access.always")}
          </Button>
        )}
        <Button
          disabled={pending}
          className="text-muted"
          onClick={() => void decide("deny")}
        >
          {t(confirming ? "station.cancel" : "access.deny")}
        </Button>
      </div>
      {failed && (
        <p role="alert" className="text-xs text-coral">
          {t("access.busy")}
        </p>
      )}
    </section>
  );
}
