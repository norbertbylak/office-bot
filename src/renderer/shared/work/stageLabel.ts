import type { TFunction } from "i18next";
import { stageLabel as formatStage } from "#shared/work/stageLabels";

export function stageLabel(t: TFunction, id: string, label: string) {
  return formatStage(id, label, (stage) => t(`ticketStages.${stage}`));
}
