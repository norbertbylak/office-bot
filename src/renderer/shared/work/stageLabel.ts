import type { TFunction } from "i18next";
import { defaultStages, isBuiltInStage } from "#shared/work/tickets";

// Only translate built-in names. Custom labels belong to the workspace.
export function stageLabel(t: TFunction, id: string, label: string) {
  return isBuiltInStage(id) && label === defaultStages[id]
    ? t(`ticketStages.${id}`)
    : label;
}
