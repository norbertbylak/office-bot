import type { TFunction } from "i18next";
import type { FlowDraft } from "#shared/work/workflows";
export function scheduleLabel(flow: FlowDraft, t: TFunction) {
  if (flow.schedule === "interval")
    return t("jobs.every", { minutes: String(flow.minutes) });
  if (flow.schedule === "manual") return t("jobs.manual");
  return `${t(`jobs.${flow.schedule}`)} · ${flow.time}`;
}
