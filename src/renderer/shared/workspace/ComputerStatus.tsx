import { useTranslation } from "react-i18next";
import { useWorkspaceQuery } from "./useWorkspaceQuery";

function readStatus() {
  return window.officeBot.desktopStatus();
}

export function ComputerStatus() {
  const { t } = useTranslation();
  const { data: status, refresh } = useWorkspaceQuery("desktop", readStatus);

  if (!status || status === "ready") {
    return null;
  }

  return (
    <div className="mt-2 flex items-center justify-between gap-3 rounded-xl bg-accent/10 px-3 py-2 text-xs">
      <span>{t(`execution.${status}`)}</span>
      {status !== "unavailable" && (
        <button
          type="button"
          className="shrink-0 font-medium text-accent hover:underline"
          onClick={() =>
            void window.officeBot.desktopStatus(true).then(refresh, refresh)
          }
        >
          {t("execution.settings")} ↗
        </button>
      )}
    </div>
  );
}
