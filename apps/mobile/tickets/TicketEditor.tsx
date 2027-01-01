import { useMentionEditor } from "../ui/useMentionEditor";
import { useDraft, type Drafts, type EditorDraft } from "../drafts";
import type { Submit } from "./useSubmission";
import { Uploads } from "./Uploads";
import { confirm } from "../ui/confirm";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import type { Board, Summary, Ticket } from "@office-bot/shared";
import { revisionOf } from "../../../src/shared/work/revision";
import { ticketLimits } from "../../../src/shared/work/tickets";
import { t } from "../strings";
import { Button, Field, Header } from "../ui/Controls";
import { shared } from "../ui/theme";
import { Choice, statusName } from "./TicketFields";

interface TicketEditorProps {
  ticket?: Ticket;
  agents: Summary["agents"];
  statuses: Board["statuses"];
  onBack: () => void;
  onSave: Submit;
  drafts: Drafts;
  goals: NonNullable<Board["goals"]>;
  busy: boolean;
}

export function TicketEditor({
  ticket,
  drafts,
  goals,
  agents,
  statuses,
  onBack,
  onSave,
  busy,
}: TicketEditorProps) {
  const key = ticket
    ? (`editor:${ticket.id}:${ticket.version}` as const)
    : "editor:new";
  const [saved, update] = useDraft(drafts, key);
  const value: EditorDraft = saved ?? {
    draft: {
      title: ticket?.title ?? "",
      description: ticket?.description ?? "",
      mentions: ticket?.mentions,
      agentId: ticket?.agentId ?? null,
      status:
        ticket?.status === "waiting" ? "todo" : (ticket?.status ?? "todo"),
      goalId: ticket?.goalId,
    },
  };
  const { draft, uploads, removedFiles = [], newGoal = "" } = value;
  const { title, description, agentId, status, goalId } = draft;
  const dependencies =
    value.dependencies ?? ticket?.dependsOn?.join(", ") ?? "";
  function change(patch: Partial<typeof draft>) {
    update({ ...value, draft: { ...draft, ...patch } });
  }
  const editor = useMentionEditor({
    text: description,
    mentions: draft.mentions,
    limit: ticketLimits.description,
    agents,
    update: (description, mentions) => change({ description, mentions }),
  });
  const assignees = [
    { id: null, name: t.unassigned },
    { id: "me", name: t.me },
    ...agents,
  ];

  function save() {
    const send = () =>
      onSave(
        {
          type: "ticket",
          ...(ticket && { current: revisionOf(ticket) }),
          draft: {
            ...draft,
            dependsOn: dependencies.trim()
              ? dependencies.split(",").map(Number)
              : [],
          },
          files: uploads?.length ? uploads : undefined,
          removedFiles,
          ...(newGoal.trim() && { newGoal }),
        },
        key,
      );
    if (removedFiles.length || status === "todo") {
      confirm(
        title,
        [
          status === "todo" ? t.startWork : status,
          ...(ticket?.files
            ?.filter((f) => removedFiles.includes(f.id))
            .map((f) => t.remove + " " + f.name) ?? []),
        ].join("\n"),
        send,
      );
    } else {
      send();
    }
  }

  return (
    <View style={shared.flex}>
      <Header back={onBack} title={ticket ? t.edit : t.newTicket} />
      <ScrollView
        contentContainerStyle={shared.body}
        keyboardShouldPersistTaps="handled"
      >
        <Field
          value={title}
          onChangeText={(title) => change({ title })}
          placeholder={t.title}
          maxLength={ticketLimits.title}
        />
        <Field
          style={styles.description}
          multiline
          placeholder={t.description}
          {...editor.input}
        />
        {editor.suggestions}
        <Uploads
          files={uploads}
          onChange={(files) => update({ ...value, uploads: files })}
        />
        {ticket?.files?.map((file) => (
          <Choice
            key={file.id}
            title={t.remove + " · " + file.name}
            selected={removedFiles.includes(file.id)}
            onPress={() =>
              update({
                ...value,
                removedFiles: removedFiles.includes(file.id)
                  ? removedFiles.filter((id) => id !== file.id)
                  : [...removedFiles, file.id],
              })
            }
          />
        ))}
        <Text style={shared.label}>{t.goal}</Text>
        <View style={shared.wrap}>
          {goals.map((goal) => (
            <Choice
              key={goal.id}
              title={goal.name}
              selected={goal.id === goalId && !newGoal}
              onPress={() =>
                update({
                  ...value,
                  newGoal: "",
                  draft: {
                    ...draft,
                    goalId: goal.id === goalId ? null : goal.id,
                  },
                })
              }
            />
          ))}
        </View>
        <Field
          placeholder={t.goal}
          value={newGoal}
          onChangeText={(text) => update({ ...value, newGoal: text })}
          maxLength={ticketLimits.goalName}
        />
        <Field
          placeholder={t.depends}
          value={dependencies}
          onChangeText={(text) => update({ ...value, dependencies: text })}
        />
        <Text style={shared.label}>{t.assignee}</Text>
        <View style={shared.wrap}>
          {assignees.map((item) => (
            <Choice
              key={item.id ?? "none"}
              title={item.name}
              selected={agentId === item.id}
              onPress={() => change({ agentId: item.id })}
            />
          ))}
        </View>
        <Text style={shared.label}>{t.status}</Text>
        <View style={shared.wrap}>
          {statuses.map((item) => (
            <Choice
              key={item.id}
              title={statusName(item.id, item.label)}
              selected={item.id === status}
              onPress={() => change({ status: item.id })}
            />
          ))}
        </View>
        {saved && <Button title={t.discard} onPress={() => update()} />}
        <Button
          title={t.save}
          icon="check"
          primary
          disabled={busy || !title.trim()}
          onPress={save}
        />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  description: { minHeight: 130, textAlignVertical: "top" },
});
