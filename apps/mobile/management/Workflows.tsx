import { useState } from "react";
import { Text, View } from "react-native";
import { randomUUID } from "expo-crypto";
import { revisionOf } from "../../../src/shared/work/revision";
import { isBuiltInStage } from "../../../src/shared/work/tickets";
import {
  schedules,
  stepKinds,
  conditions,
  isActive,
  type Workflow,
  type StepDraft,
} from "../../../src/shared/work/workflows";
import { t } from "../strings";
import { Choice } from "../tickets/TicketFields";
import type { Submit } from "../tickets/useSubmission";
import { Button, Field } from "../ui/Controls";
import { confirm } from "../ui/confirm";
import { shared } from "../ui/theme";
import type { Tools } from "./types";

type Props = Tools & { submit: Submit };

export function Statuses({ submit, state, busy }: Props) {
  const [previous] = useState(state.statuses);
  const [statuses, set] = useState(previous);

  return (
    <>
      {statuses.map((row) => (
        <View style={shared.row} key={row.id}>
          <Field
            style={shared.flex}
            value={row.label}
            placeholder={row.id}
            onChangeText={(label) =>
              set(
                statuses.map((item) =>
                  item === row ? { ...row, label } : item,
                ),
              )
            }
          />
          {!isBuiltInStage(row.id) && (
            <Button
              compact
              icon="x"
              title={t.remove}
              onPress={() => set(statuses.filter((item) => item !== row))}
            />
          )}
        </View>
      ))}
      <Button
        title={t.add}
        onPress={() => set([...statuses, { id: randomUUID(), label: "" }])}
      />
      <Button
        primary
        title={t.save}
        disabled={busy}
        onPress={() =>
          confirm(
            t.status,
            t.manageHint + "\n" + statuses.map((row) => row.label).join(" · "),
            () => submit({ type: "statuses", previous, statuses }),
          )
        }
      />
    </>
  );
}

function Editor({
  state,
  busy,
  submit,
  original,
  back,
}: Props & { original?: Workflow; back: () => void }) {
  const blank: StepDraft = {
    agentId: state.office.assignments[0]!.agent.id,
    kind: "agent",
    prompt: "",
    approval: false,
  };
  const [name, setName] = useState(original?.name ?? "");
  const [schedule, setSchedule] = useState(original?.schedule ?? "manual");
  const [minutes, setMinutes] = useState(String(original?.minutes ?? 60));
  const [time, setTime] = useState(original?.time ?? "09:00");
  const [steps, setSteps] = useState(() =>
    (original?.steps ?? [blank]).map((step) => ({
      ...step,
      key: randomUUID(),
    })),
  );
  const [enabled, setEnabled] = useState(!!original?.next);
  function save() {
    const draft = {
      name,
      schedule,
      minutes: Number(minutes),
      time,
      steps: steps.map(({ key, ...step }) => {
        void key;

        return step;
      }),
    };
    confirm(
      name,
      [
        t.flowWarning,
        schedule,
        ...steps.map((step) => step.kind + " · " + step.prompt),
      ].join("\n"),
      () =>
        submit({
          type: "workflow",
          draft,
          enabled,
          current: original && revisionOf(original),
        }),
    );
  }

  return (
    <>
      <Button title={t.back} onPress={back} />
      <Field value={name} onChangeText={setName} placeholder={t.name} />
      <Text style={shared.label}>{t.schedule}</Text>
      <View style={shared.wrap}>
        {schedules.map((item) => (
          <Choice
            key={item}
            selected={schedule === item}
            title={item}
            onPress={() => setSchedule(item)}
          />
        ))}
      </View>
      {schedule === "interval" && (
        <Field
          value={minutes}
          onChangeText={setMinutes}
          keyboardType="number-pad"
          placeholder={t.minutes}
        />
      )}
      {(schedule === "daily" || schedule === "weekdays") && (
        <Field value={time} onChangeText={setTime} placeholder="HH:mm" />
      )}
      {schedule !== "manual" && (
        <Choice
          selected={enabled}
          title={t.enabled}
          onPress={() => setEnabled(!enabled)}
        />
      )}
      {steps.map((step, index) => {
        function change(patch: Partial<StepDraft>) {
          setSteps(
            steps.map((item, i) =>
              index === i ? { ...item, ...patch } : item,
            ),
          );
        }

        return (
          <View style={shared.card} key={step.key}>
            <Text style={shared.name}>
              {t.step} {index + 1}
            </Text>
            <View style={shared.wrap}>
              {stepKinds.map((kind) =>
                kind === "condition" && !index ? null : (
                  <Choice
                    key={kind}
                    title={kind}
                    selected={kind === step.kind}
                    onPress={() =>
                      change({ kind, approval: false, prompt: "" })
                    }
                  />
                ),
              )}
            </View>
            {step.kind === "condition" ? (
              <View style={shared.wrap}>
                {conditions.map((prompt) => (
                  <Choice
                    key={prompt}
                    title={prompt}
                    selected={step.prompt === prompt}
                    onPress={() => change({ prompt })}
                  />
                ))}
              </View>
            ) : (
              <>
                <View style={shared.wrap}>
                  {state.office.assignments.map(({ agent }) => (
                    <Choice
                      key={agent.id}
                      title={agent.name}
                      selected={step.agentId === agent.id}
                      onPress={() =>
                        change({ agentId: agent.id, project: undefined })
                      }
                    />
                  ))}
                </View>
                <View style={shared.wrap}>
                  {[undefined, ...state.locations.projects].map((project) => (
                    <Choice
                      key={project ?? "default"}
                      title={project ?? t.inherit}
                      selected={step.project === project}
                      onPress={() => change({ project })}
                    />
                  ))}
                </View>
                <Field
                  multiline
                  value={step.prompt}
                  placeholder={t.prompt}
                  onChangeText={(prompt) => change({ prompt })}
                />
                {step.kind === "agent" && (
                  <Choice
                    selected={step.approval}
                    title={t.approval}
                    onPress={() => change({ approval: !step.approval })}
                  />
                )}
              </>
            )}
            {steps.length > 1 && (
              <Button
                title={t.remove}
                onPress={() => setSteps(steps.filter((_, i) => i !== index))}
              />
            )}
          </View>
        );
      })}
      {steps.length < 12 && (
        <Button
          title={t.add}
          onPress={() => setSteps([...steps, { ...blank, key: randomUUID() }])}
        />
      )}
      <Button
        primary
        title={t.save}
        disabled={busy || !name.trim()}
        onPress={save}
      />
    </>
  );
}

export function Workflows(props: Props) {
  const { state, busy, submit } = props;
  const [editing, edit] = useState<Workflow | "new">();
  if (editing) {
    return (
      <Editor
        {...props}
        original={editing === "new" ? undefined : editing}
        back={() => edit(undefined)}
      />
    );
  }

  return (
    <>
      <Button primary title={t.add} onPress={() => edit("new")} />
      {state.workflows.map((flow) => (
        <View key={flow.id} style={shared.panel}>
          <Text style={shared.heading}>{flow.name}</Text>
          <Text style={shared.caption}>
            {flow.schedule} · {flow.steps.length} ·{" "}
            {flow.next ? new Date(flow.next).toLocaleString() : t.off}
          </Text>
          <Text style={shared.text}>
            {flow.steps
              .map((step) => step.kind + " · " + step.prompt)
              .join("\n")}
          </Text>
          <View style={shared.wrap}>
            <Button title={t.edit} onPress={() => edit(flow)} />
            {(["run", flow.next ? "pause" : "resume", "delete"] as const).map(
              (type) => {
                if (
                  (type === "resume" || type === "pause") &&
                  flow.schedule === "manual"
                ) {
                  return null;
                }
                const title = type === "delete" ? t.remove : t[type];

                return (
                  <Button
                    key={type}
                    title={title}
                    disabled={busy}
                    onPress={() =>
                      confirm(
                        flow.name,
                        type === "delete"
                          ? t.deleteFlow
                          : title + "\n" + t.flowWarning,
                        () => submit({ type, current: revisionOf(flow) }),
                        type === "delete",
                      )
                    }
                  />
                );
              },
            )}
          </View>
          {state.runs
            .filter((run) => run.flowId === flow.id)
            .map((run) => (
              <View key={run.id} style={shared.card}>
                <Text selectable style={shared.text}>
                  #{run.id} · {run.status} · {run.summary}
                </Text>
                {isActive(run) && (
                  <Button
                    disabled={busy}
                    title={t.stop}
                    onPress={() =>
                      confirm(flow.name, t.stop + " #" + run.id, () =>
                        submit({ type: "cancel", runId: run.id }),
                      )
                    }
                  />
                )}
              </View>
            ))}
        </View>
      ))}
    </>
  );
}
