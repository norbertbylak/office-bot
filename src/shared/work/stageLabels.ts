import { defaultStages, isBuiltInStage, type StageId } from "./tickets";

export const polishStages: Record<StageId, string> = {
  backlog: "Backlog",
  todo: "Do zrobienia",
  waiting: "Oczekuje",
  running: "W trakcie",
  question: "Wymaga odpowiedzi",
  consulting: "Konsultacja z agentem",
  review: "W przeglądzie",
  merge: "Do scalenia",
  blocked: "Zablokowane",
  done: "Gotowe",
};

// Only translate built-in names. Custom labels belong to the workspace.
export function stageLabel(
  id: string,
  label: string | undefined,
  translate: (stage: StageId) => string,
) {
  return isBuiltInStage(id) &&
    (label === undefined || label === defaultStages[id])
    ? translate(id)
    : (label ?? id);
}
