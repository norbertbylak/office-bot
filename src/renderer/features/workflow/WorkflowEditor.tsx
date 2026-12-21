import { useDraft } from "../../shared/workspace/drafts";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ArrowDown, ArrowUp, Clock3, Plus, Trash2 } from "lucide-react";
import { revisionOf } from "#shared/work/revision";
import {
  conditions,
  stepKinds,
  type StepKind,
  schedules,
  workflowLimits,
  type FlowDraft,
  type Schedule,
  type StepDraft,
  type Workflow,
} from "#shared/work/workflows";
import { Button, IconButton } from "../../ui/Controls";
import {
  caption,
  field,
  Owner,
  Sheet,
  useWorkAction,
  WorkError,
  type WorkProps,
} from "../../shared/work/WorkUI";

interface EditorProps extends Pick<WorkProps, "assignments" | "locations"> {
  initial: FlowDraft | Workflow;
  onClose: () => void;
}

export function WorkflowEditor({
  initial,
  assignments,
  locations,
  onClose,
}: EditorProps) {
  const { t } = useTranslation();
  const current = "id" in initial ? initial : undefined;
  const { value, change, discard, dirty } = useDraft(
    current
      ? `workflow:${current.id}:${current.version}`
      : `workflow:new:${initial.name}`,
    () => ({
      name: initial.name,
      schedule: initial.schedule,
      minutes: String(initial.minutes),
      time: initial.time,
      steps: initial.steps.map((step) => ({
        ...step,
        key: crypto.randomUUID(),
        project: step.project ?? "",
      })),
      enabled: Boolean(current?.next),
    }),
  );
  const { name, schedule, minutes, time, steps, enabled } = value;
  function setSteps(next: typeof steps) {
    change({ ...value, steps: next });
  }
  function finish() {
    discard();
    onClose();
  }
  const [confirm, setConfirm] = useState(false);
  const { error, submit, pending } = useWorkAction();
  function patch(key: string, change: Partial<StepDraft>) {
    setSteps(
      steps.map((step) => (step.key === key ? { ...step, ...change } : step)),
    );
  }
  function move(index: number, to: number) {
    const next = steps.slice();
    next.splice(to, 0, ...next.splice(index, 1));
    setSteps(next);
  }
  const scripts = steps.some((step) => step.kind === "script");
  const draft: FlowDraft = {
    name,
    schedule,
    minutes: schedule === "interval" ? Number(minutes) : 5,
    time: time || "09:00",
    steps: steps.map(({ kind, prompt, agentId, approval, project }) => ({
      ...(kind && kind !== "agent" && { kind }),
      ...(project && kind !== "condition" && { project }),
      prompt,
      agentId,
      approval,
    })),
  };

  return (
    <Sheet title={t(current ? "jobs.edit" : "jobs.newFlow")} onClose={onClose}>
      <form
        className="space-y-5"
        onSubmit={(event) => {
          event.preventDefault();
          submit(
            {
              type: "workflow",
              draft,
              enabled,
              ...(current && { current: revisionOf(current) }),
            },
            finish,
          );
        }}
      >
        <input
          className="w-full bg-transparent text-xl font-semibold tracking-tight placeholder:text-muted focus-visible:outline-none"
          aria-label={t("jobs.name")}
          placeholder={t("jobs.name")}
          required
          maxLength={workflowLimits.name}
          value={name}
          onChange={(event) => change({ ...value, name: event.target.value })}
        />
        <div className="flex items-end gap-3 rounded-xl bg-raised/50 p-3">
          <Clock3 size={18} className="mb-2.5 text-accent" />
          <label className={caption + " flex-1"}>
            {t("jobs.trigger")}
            <select
              value={schedule}
              className={field}
              onChange={(event) =>
                change({ ...value, schedule: event.target.value as Schedule })
              }
            >
              {schedules.map((key) => (
                <option key={key} value={key}>
                  {t(`jobs.${key}`)}
                </option>
              ))}
            </select>
          </label>
          {schedule === "interval" && (
            <label className={caption + " w-32"}>
              {t("jobs.minutes")}
              <input
                className={field}
                required
                type="number"
                min={1}
                max={workflowLimits.intervalMinutes}
                value={minutes}
                onChange={(event) =>
                  change({ ...value, minutes: event.target.value })
                }
              />
            </label>
          )}
          {(schedule === "daily" || schedule === "weekdays") && (
            <label className={caption}>
              {t("jobs.time")}
              <input
                className={field}
                required
                type="time"
                value={time}
                onChange={(event) =>
                  change({ ...value, time: event.target.value })
                }
              />
            </label>
          )}
        </div>
        <div>
          {steps.map((step, index) => {
            return (
              <div
                key={step.key}
                className="relative flex gap-3 pb-4 before:absolute before:top-7 before:bottom-0 before:left-3 before:w-px before:bg-line last:before:hidden"
              >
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
                      onChange={(event) => {
                        const kind = event.target.value as StepKind;
                        patch(step.key, {
                          kind,
                          approval: false,
                          prompt: kind === "condition" ? "truthy" : "",
                        });
                      }}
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
                    <div className="flex">
                      <IconButton
                        label={t("jobs.up")}
                        disabled={
                          !index || (index === 1 && step.kind === "condition")
                        }
                        onClick={() => move(index, index - 1)}
                      >
                        <ArrowUp />
                      </IconButton>
                      <IconButton
                        label={t("jobs.down")}
                        disabled={
                          index === steps.length - 1 ||
                          (!index && steps[1]?.kind === "condition")
                        }
                        onClick={() => move(index, index + 1)}
                      >
                        <ArrowDown />
                      </IconButton>
                      <IconButton
                        label={t("jobs.remove")}
                        disabled={
                          steps.length === 1 ||
                          (!index && steps[1]?.kind === "condition")
                        }
                        onClick={() =>
                          setSteps(
                            steps.filter((item) => item.key !== step.key),
                          )
                        }
                      >
                        <Trash2 />
                      </IconButton>
                    </div>
                  </div>
                  {step.kind === "condition" ? (
                    <label className={caption}>
                      {t("jobs.conditionRule")}
                      <select
                        className={field}
                        value={step.prompt}
                        onChange={(event) =>
                          patch(step.key, { prompt: event.target.value })
                        }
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
                        onProject={(project) => patch(step.key, { project })}
                        onChange={(agentId) =>
                          patch(step.key, {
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
                        onChange={(event) =>
                          patch(step.key, { prompt: event.target.value })
                        }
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
                              patch(step.key, {
                                approval: event.target.checked,
                              })
                            }
                          />
                          {t("jobs.gate")}
                        </label>
                      )}{" "}
                    </>
                  )}
                </div>
              </div>
            );
          })}
          <Button
            className="ml-9"
            disabled={steps.length >= workflowLimits.steps}
            onClick={() =>
              setSteps([
                ...steps,
                {
                  key: crypto.randomUUID(),
                  project: steps.at(-1)!.project,
                  prompt: "",
                  agentId: steps.at(-1)!.agentId,
                  approval: false,
                },
              ])
            }
          >
            <Plus />
            {t("jobs.add")}
          </Button>
          <p className="mt-3 ml-9 text-xs leading-relaxed text-muted">
            {t("jobs.handoff")}
          </p>
        </div>
        {schedule !== "manual" && (
          <div className="space-y-1 border-t border-line pt-4">
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                className="accent-accent"
                checked={enabled}
                onChange={(event) =>
                  change({ ...value, enabled: event.target.checked })
                }
              />
              {t("jobs.enable")}
            </label>
            <p className="text-xs leading-relaxed text-muted">
              {t("jobs.background")}
            </p>
          </div>
        )}
        {error && <WorkError />}
        <footer className="flex items-center justify-end gap-2">
          {current && (
            <button
              type="button"
              className="mr-auto text-xs text-coral"
              disabled={pending}
              onClick={() => {
                if (confirm) {
                  submit(
                    { type: "delete", current: revisionOf(current) },
                    finish,
                  );
                } else {
                  setConfirm(true);
                }
              }}
            >
              {t(confirm ? "jobs.confirm" : "jobs.delete")}
            </button>
          )}
          <Button disabled={pending} onClick={dirty ? finish : onClose}>
            {t(dirty ? "jobs.discard" : "station.cancel")}
          </Button>
          <Button
            type="submit"
            tone="primary"
            disabled={
              pending ||
              !name.trim() ||
              steps.some(
                (step) =>
                  (step.kind !== "condition" && !step.agentId) ||
                  !step.prompt.trim(),
              )
            }
          >
            {t(scripts ? "jobs.allowScripts" : "jobs.save")}
          </Button>
        </footer>
      </form>
    </Sheet>
  );
}
