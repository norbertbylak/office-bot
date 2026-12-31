import { useState, type SubmitEvent } from "react";
import { useTranslation } from "react-i18next";
import { revisionOf } from "#shared/work/revision";
import {
  workflowLimits,
  type FlowDraft,
  type Workflow,
} from "#shared/work/workflows";
import type { WorkflowForm } from "#shared/workspace/drafts";
import { useDraft } from "../../shared/workspace/drafts";
import {
  Sheet,
  useWorkAction,
  WorkError,
  type WorkProps,
} from "../../shared/work/WorkUI";
import { Button } from "../../ui/Controls";
import { WorkflowSteps } from "./WorkflowSteps";
import { WorkflowSchedule } from "./WorkflowSchedule";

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

  const { name, steps, schedule, enabled } = value;
  const [confirm, setConfirm] = useState(false);
  const { error, submit, pending } = useWorkAction();
  const scripts = steps.some((step) => step.kind === "script");
  const canSave =
    !pending &&
    !!name.trim() &&
    steps.every(
      (step) =>
        (step.kind === "condition" || !!step.agentId) && !!step.prompt.trim(),
    );

  function patch(fields: Partial<WorkflowForm>) {
    change({ ...value, ...fields });
  }

  function finish() {
    discard();
    onClose();
  }

  function save(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSave) {
      return;
    }
    const { minutes, time } = value;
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

    submit(
      {
        type: "workflow",
        draft,
        enabled,
        ...(current && { current: revisionOf(current) }),
      },
      finish,
    );
  }

  function remove() {
    if (!current || pending) {
      return;
    }
    if (!confirm) {
      setConfirm(true);

      return;
    }
    submit({ type: "delete", current: revisionOf(current) }, finish);
  }

  return (
    <Sheet title={t(current ? "jobs.edit" : "jobs.newFlow")} onClose={onClose}>
      <form className="space-y-5" onSubmit={save}>
        <input
          className="w-full bg-transparent text-xl font-semibold tracking-tight placeholder:text-muted focus-visible:outline-none"
          aria-label={t("jobs.name")}
          placeholder={t("jobs.name")}
          required
          maxLength={workflowLimits.name}
          value={name}
          onChange={(event) => patch({ name: event.target.value })}
        />

        <WorkflowSchedule value={value} onChange={patch} />
        <WorkflowSteps
          steps={steps}
          assignments={assignments}
          locations={locations}
          onChange={(steps) => patch({ steps })}
        />
        {schedule !== "manual" && (
          <div className="space-y-1 border-t border-line pt-4">
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                className="accent-accent"
                checked={enabled}
                onChange={(event) => patch({ enabled: event.target.checked })}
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

              onClick={remove}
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

            disabled={!canSave}
          >
            {t(scripts ? "jobs.allowScripts" : "jobs.save")}
          </Button>
        </footer>
      </form>
    </Sheet>
  );
}
