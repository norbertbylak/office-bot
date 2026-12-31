import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import {
  conditions,
  stepKinds,
  workflowLimits,
  type StepKind,
  type StepDraft,
} from "#shared/work/workflows";
import type { WorkflowForm } from "#shared/workspace/drafts";
import { Button, IconButton } from "../../ui/Controls";
import {
  caption,
  field,
  Owner,
  type WorkProps,
} from "../../shared/work/WorkUI";

type Steps = WorkflowForm["steps"];
type TeamProps = Pick<WorkProps, "assignments" | "locations">;

interface StepsProps extends TeamProps {
  steps: Steps;
  onChange: (steps: Steps) => void;
}

export function WorkflowSteps({
  steps,
  onChange,
  assignments,
  locations,
}: StepsProps) {
  const { t } = useTranslation();

  function patch(key: string, change: Partial<StepDraft>) {
    onChange(
      steps.map((step) => (step.key === key ? { ...step, ...change } : step)),
    );
  }

  function move(index: number, to: number) {
    const next = steps.slice();
    next.splice(to, 0, ...next.splice(index, 1));
    onChange(next);
  }

  function addStep() {
    const previous = steps.at(-1)!;
    onChange([
      ...steps,
      {
        key: crypto.randomUUID(),
        project: previous.project,
        prompt: "",
        agentId: previous.agentId,
        approval: false,
      },
    ]);
  }

  return (
    <div>
      {steps.map((step, index) => {
        // A condition depends on the output of a previous step.
        const keepFirst = index === 0 && steps[1]?.kind === "condition";

        return (
          <StepEditor
            key={step.key}
            step={step}
            index={index}
            assignments={assignments}
            locations={locations}
            onChange={(change) => patch(step.key, change)}
          >
            <div className="flex">
              <IconButton
                label={t("jobs.up")}
                disabled={!index || (index === 1 && step.kind === "condition")}
                onClick={() => move(index, index - 1)}
              >
                <ArrowUp />
              </IconButton>
              <IconButton
                label={t("jobs.down")}
                disabled={index === steps.length - 1 || keepFirst}
                onClick={() => move(index, index + 1)}
              >
                <ArrowDown />
              </IconButton>
              <IconButton
                label={t("jobs.remove")}
                disabled={steps.length === 1 || keepFirst}
                onClick={() =>
                  onChange(steps.filter((item) => item.key !== step.key))
                }
              >
                <Trash2 />
              </IconButton>
            </div>
          </StepEditor>
        );
      })}
      <Button
        className="ml-9"
        disabled={steps.length >= workflowLimits.steps}
        onClick={addStep}
      >
        <Plus />
        {t("jobs.add")}
      </Button>
      <p className="mt-3 ml-9 text-xs leading-relaxed text-muted">
        {t("jobs.handoff")}
      </p>
    </div>
  );
}

interface StepEditorProps extends TeamProps {
  step: Steps[number];
  index: number;
  children: ReactNode;
  onChange: (change: Partial<StepDraft>) => void;
}

function StepEditor({
  step,
  index,
  assignments,
  locations,
  onChange,
  children,
}: StepEditorProps) {
  const { t } = useTranslation();
  function changeKind(kind: StepKind) {
    onChange({
      kind,
      approval: false,
      prompt: kind === "condition" ? "truthy" : "",
    });
  }

  return (
    <div className="relative flex gap-3 pb-4 before:absolute before:top-7 before:bottom-0 before:left-3 before:w-px before:bg-line last:before:hidden">
      <span className="grid size-6 shrink-0 place-items-center rounded-full bg-accent/15 text-xs font-medium text-accent">
        {index + 1}
      </span>
      <div className="min-w-0 flex-1 space-y-3 rounded-xl border border-line p-3">
        <div className="flex items-center justify-between gap-2">
          <select
            aria-label={t("jobs.stepType", {
              number: String(index + 1),
            })}
            value={step.kind ?? "agent"}
            className="max-w-40 cursor-pointer rounded-lg bg-raised px-2 py-1 text-sm font-medium text-ink"
            onChange={(event) => changeKind(event.target.value as StepKind)}
          >
            {stepKinds.map((kind) => (
              <option
                key={kind}
                value={kind}
                disabled={kind === "condition" && !index}
              >
                {t(`jobs.${kind}Step`)}
              </option>
            ))}
          </select>
          {children}
        </div>
        {step.kind === "condition" ? (
          <label className={caption}>
            {t("jobs.conditionRule")}
            <select
              className={field}
              value={step.prompt}
              onChange={(event) => onChange({ prompt: event.target.value })}
            >
              {conditions.map((condition) => (
                <option key={condition} value={condition}>
                  {t(`jobs.${condition}`)}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <>
            <Owner
              assignments={assignments}
              locations={locations}
              optional={!step.agentId}
              value={step.agentId}
              project={step.project}
              onProject={(project) => onChange({ project })}
              onChange={(agentId) =>
                onChange({
                  agentId,
                  project: locations.projects.includes(step.project)
                    ? step.project
                    : "",
                })
              }
            />
            <textarea
              aria-label={t("jobs.step", {
                number: String(index + 1),
              })}
              rows={3}
              className={
                field +
                " field-sizing-content max-h-48 min-h-20 resize-y" +
                (step.kind === "script" ? " font-mono text-sm" : "")
              }
              placeholder={t(
                step.kind === "script"
                  ? "jobs.scriptPlaceholder"
                  : "jobs.prompt",
              )}
              required
              maxLength={workflowLimits.prompt}
              value={step.prompt}
              onChange={(event) => onChange({ prompt: event.target.value })}
            />
            {step.kind === "script" ? (
              <p className="text-xs leading-relaxed text-muted">
                {t("jobs.scriptHint")}
              </p>
            ) : (
              <label className="flex w-fit items-center gap-2 text-xs">
                <input
                  type="checkbox"
                  className="accent-accent"
                  checked={step.approval}
                  onChange={(event) =>
                    onChange({
                      approval: event.target.checked,
                    })
                  }
                />
                {t("jobs.gate")}
              </label>
            )}
          </>
        )}
      </div>
    </div>
  );
}
