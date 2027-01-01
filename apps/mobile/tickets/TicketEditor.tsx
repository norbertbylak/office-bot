import { useState, type ReactNode } from "react";
import Feather from "@expo/vector-icons/Feather";
import type { OfficeClient } from "@office-bot/client";
import type { Live } from "../data";
import { Sheet, Option } from "../ui/Sheet";
import { Avatar } from "../ui/Avatar";
import { Assignees, Stages, Goals } from "./TicketOptions";
import { StageMark } from "./StageMark";
import { TicketPicker } from "./TicketPicker";
import { useMentionEditor } from "../ui/useMentionEditor";
import { useDraft, type Drafts, type EditorDraft } from "../drafts";
import type { Submit } from "./useSubmission";
import { Uploads } from "./Uploads";
import { confirm } from "../ui/confirm";
import {
  ScrollView,
  StyleSheet,
  Text,
  View,
  Pressable,
  Keyboard,
} from "react-native";
import type { Board, Summary, Ticket } from "@office-bot/shared";
import { editableFields } from "../../../src/shared/work/editableFields";
import { revisionOf } from "../../../src/shared/work/revision";
import { ticketLimits } from "../../../src/shared/work/tickets";
import { t } from "../strings";
import { Button, Field, Header } from "../ui/Controls";
import { shared, colors } from "../ui/theme";
import { nameFor, statusName } from "./TicketFields";

interface PropertyProps {
  title: string;
  value: string;
  onOpen: () => void;
  leading?: ReactNode;
}
function Property({ title, value, onOpen, leading }: PropertyProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityValue={{ text: value }}
      style={({ pressed }) => [styles.property, pressed && shared.pressed]}
      onPress={onOpen}
    >
      <Text style={styles.propertyLabel}>{title}</Text>
      {leading}
      <Text numberOfLines={1} style={styles.value}>
        {value}
      </Text>
      <Feather name="chevron-down" color={colors.dim} size={15} />
    </Pressable>
  );
}

interface TicketEditorProps {
  management: boolean;
  client: OfficeClient;
  live: Live;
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
  management,
  client,
  live,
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
    draft: ticket
      ? editableFields(ticket)
      : { title: "", description: "", agentId: null, status: "todo" },
  };
  const { draft, uploads, newGoal = "" } = value;
  const removedFiles = management ? (value.removedFiles ?? []) : [];
  const { title, description, agentId, status, goalId } = draft;
  const dependencies = draft.dependsOn ?? ticket?.dependsOn ?? [];
  const [page, show] = useState<
    "goal" | "status" | "assignee" | "prerequisites" | "attachments"
  >();
  const [adding, addGoal] = useState(false);
  const selectedAgent = agents.find((agent) => agent.id === agentId);
  const stage = statuses.find((stage) => stage.id === status);
  const goal = goals.find((item) => item.id === goalId);
  const fileCount =
    (uploads?.length ?? 0) + (ticket?.files.length ?? 0) - removedFiles.length;
  function open(key: NonNullable<typeof page>) {
    Keyboard.dismiss();
    show(key);
  }
  function close() {
    show(undefined);
    addGoal(false);
  }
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
  function save() {
    const send = () =>
      onSave(
        {
          type: "ticket",
          ...(ticket && { current: revisionOf(ticket) }),
          draft: {
            ...draft,
            dependsOn: dependencies,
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
      <Header back={onBack} title={ticket ? "TASK-" + ticket.id : t.newTicket}>
        <Button
          title={t.save}
          icon="check"
          primary
          compact
          disabled={busy || !title.trim()}
          onPress={save}
        />
      </Header>
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
      >
        <Field
          style={styles.title}
          multiline
          value={title}
          onChangeText={(title) => change({ title })}
          accessibilityLabel={t.title}
          placeholder={t.draftTitle}
          maxLength={ticketLimits.title}
        />
        <Field
          style={styles.description}
          multiline
          placeholder={t.composeHint}
          accessibilityLabel={t.description}
          {...editor.input}
        />
        {editor.suggestions}
        <View style={styles.fields}>
          <Property
            title={t.status}
            value={statusName(status, stage?.label)}
            leading={<StageMark status={status} />}
            onOpen={() => open("status")}
          />
          <Property
            title={t.assignee}
            value={nameFor(agentId, agents)}
            leading={
              selectedAgent ? (
                <Avatar
                  name={selectedAgent.name}
                  index={selectedAgent.avatar}
                  size={28}
                />
              ) : (
                <Feather name="user" color={colors.muted} size={16} />
              )
            }
            onOpen={() => open("assignee")}
          />
          <Property
            title={t.goal}
            leading={<Feather name="target" color={colors.muted} size={16} />}
            value={newGoal.trim() || goal?.name || t.noGoal}
            onOpen={() => open("goal")}
          />
          <Property
            title={t.prerequisites}
            leading={<Feather name="link" color={colors.muted} size={16} />}
            value={
              dependencies.map((id) => "TASK-" + id).join(", ") ||
              t.noDependencies
            }
            onOpen={() => open("prerequisites")}
          />
          <Property
            title={t.attachments}
            leading={
              <Feather name="paperclip" color={colors.muted} size={16} />
            }
            value={fileCount ? String(fileCount) : t.attach}
            onOpen={() => open("attachments")}
          />
        </View>
        {saved && (
          <Option
            title={t.discard}
            icon="trash-2"
            danger
            onPress={() =>
              confirm(t.discard, title, () => update(), true, t.discard)
            }
          />
        )}
      </ScrollView>
      {page && (
        <Sheet title={t[page]} onClose={close}>
          {page === "status" && (
            <Stages
              statuses={statuses}
              value={status}
              onSelect={(status) => {
                change({ status });
                close();
              }}
            />
          )}
          {page === "assignee" && (
            <Assignees
              agents={agents}
              unavailable={ticket?.unavailableAgents}
              value={agentId}
              onSelect={(agentId) => {
                change({ agentId });
                close();
              }}
            />
          )}
          {page === "goal" && (
            <>
              <Option
                icon="minus-circle"
                title={t.noGoal}
                selected={!goalId && !newGoal}
                onPress={() => {
                  update({
                    ...value,
                    newGoal: "",
                    draft: { ...draft, goalId: null },
                  });
                  close();
                }}
              />
              <Goals
                goals={goals}
                value={newGoal ? null : goalId}
                onSelect={(goalId) => {
                  update({
                    ...value,
                    newGoal: "",
                    draft: { ...draft, goalId },
                  });
                  close();
                }}
              />
              {adding || newGoal ? (
                <View style={shared.row}>
                  <Field
                    style={shared.flex}
                    autoFocus
                    placeholder={t.addGoal}
                    value={newGoal}
                    onChangeText={(text) =>
                      update({
                        ...value,
                        newGoal: text,
                        draft: { ...draft, goalId: null },
                      })
                    }
                    maxLength={ticketLimits.goalName}
                  />
                  <Button
                    compact
                    title={t.apply}
                    primary
                    icon="check"
                    disabled={!newGoal.trim()}
                    onPress={close}
                  />
                </View>
              ) : (
                <Option
                  title={t.addGoal}
                  icon="plus"
                  onPress={() => addGoal(true)}
                />
              )}
            </>
          )}
          {page === "prerequisites" && (
            <TicketPicker
              client={client}
              live={live}
              ids={dependencies}
              exclude={ticket?.id}
              onChange={(ids) => change({ dependsOn: ids })}
            />
          )}
          {page === "attachments" && (
            <>
              <Uploads
                files={uploads}
                onChange={(files) => update({ ...value, uploads: files })}
              />
              {ticket?.files.map((file) =>
                management ? (
                  <Option
                    key={file.id}
                    title={file.name}
                    hint={
                      removedFiles.includes(file.id) ? t.removeFile : undefined
                    }
                    icon={
                      removedFiles.includes(file.id) ? "rotate-ccw" : "trash-2"
                    }
                    onPress={() =>
                      update({
                        ...value,
                        removedFiles: removedFiles.includes(file.id)
                          ? removedFiles.filter((id) => id !== file.id)
                          : [...removedFiles, file.id],
                      })
                    }
                  />
                ) : (
                  <Text key={file.id} style={shared.text}>
                    {file.name}
                  </Text>
                ),
              )}
            </>
          )}
        </Sheet>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 18, paddingTop: 16, paddingBottom: 28, gap: 9 },
  title: {
    backgroundColor: "transparent",
    paddingHorizontal: 0,
    paddingVertical: 4,
    fontSize: 24,
    lineHeight: 31,
    letterSpacing: -0.55,
    fontWeight: "600",
  },
  description: {
    minHeight: 108,
    paddingHorizontal: 0,
    paddingVertical: 5,
    lineHeight: 23,
    textAlignVertical: "top",
    backgroundColor: "transparent",
  },
  fields: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
  },
  property: {
    ...shared.row,
    minHeight: 52,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
  },
  propertyLabel: { ...shared.caption, width: "32%", paddingVertical: 6 },
  value: { flex: 1, fontSize: 15, color: colors.ink },
});
