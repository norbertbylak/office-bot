import { useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import type { Action, Board, Summary, Ticket } from "@office-bot/shared";
import { revisionOf } from "../../../src/shared/work/revision";
import { ticketLimits } from "../../../src/shared/work/tickets";
import { t } from "../strings";
import { Button, Field, Header } from "../ui/Controls";
import { shared } from "../ui/theme";
import { Attach, useUploads } from "./TicketFiles";
import { Choice, statusName } from "./TicketFields";

interface TicketEditorProps {
  ticket?: Ticket;
  agents: Summary["agents"];
  statuses: Board["statuses"];
  onBack: () => void;
  onSave: (action: Action) => void;
  busy: boolean;
}

export function TicketEditor({
  ticket,
  agents,
  statuses,
  onBack,
  onSave,
  busy,
}: TicketEditorProps) {
  const [title, setTitle] = useState(ticket?.title ?? "");
  const [description, setDescription] = useState(ticket?.description ?? "");
  const [agentId, setAgent] = useState(ticket?.agentId ?? null);
  const [status, setStatus] = useState(
    ticket?.status === "waiting" ? "todo" : (ticket?.status ?? "backlog"),
  );
  const draft = useUploads();
  const dependencies =
    status === "done" && ticket?.waitingOn.length ? t.dependencies : "";
  const blocked =
    agentId && ticket?.unavailableAgents.includes(agentId)
      ? t.noProject
      : dependencies;
  const assignees = [
    { id: null, name: t.unassigned },
    { id: "me", name: t.me },
    ...agents,
  ];

  function save() {
    onSave({
      type: "ticket",
      ...(ticket && { current: revisionOf(ticket) }),
      ...draft.payload,
      draft: { agentId, status, title, description },
    });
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
          onChangeText={setTitle}
          placeholder={t.title}
          maxLength={ticketLimits.title}
        />
        <Field
          style={styles.description}
          multiline
          value={description}
          onChangeText={setDescription}
          placeholder={t.description}
          maxLength={ticketLimits.description}
        />
        <Attach draft={draft} busy={busy} />
        <Text style={shared.label}>{t.assignee}</Text>
        <View style={shared.wrap}>
          {assignees.map((item) => (
            <Choice
              key={item.id ?? "none"}
              title={item.name}
              selected={agentId === item.id}
              onPress={() => setAgent(item.id)}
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
              onPress={() => setStatus(item.id)}
            />
          ))}
        </View>
        {!!blocked && <Text style={shared.error}>{blocked}</Text>}
        <Button
          title={t.save}
          icon="check"
          primary
          disabled={busy || draft.busy || !!blocked || !title.trim()}
          onPress={save}
        />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  description: { minHeight: 130, textAlignVertical: "top" },
});
