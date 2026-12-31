import { useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import type { Action, Summary, Ticket } from "@office-bot/shared";
import { canAnswer } from "../../../src/shared/work/decision";
import { revisionOf } from "../../../src/shared/work/revision";
import { ticketLimits } from "../../../src/shared/work/tickets";
import { t } from "../strings";
import { Button, Field, Header } from "../ui/Controls";
import { colors, shared } from "../ui/theme";
import { Choice, Owner } from "./TicketFields";

interface TicketActionProps {
  ticket: Ticket;
  busy: boolean;
  onSave: (action: Action) => void;
}

function TicketAction({ ticket, busy, onSave }: TicketActionProps) {
  const current = revisionOf(ticket);

  switch (ticket.status) {
    case "backlog":
      return (
        <Button
          primary
          icon="play"
          disabled={busy}
          title={t.start}
          onPress={() => onSave({ type: "queue", tickets: [current] })}
        />
      );
    case "todo":
    case "running":
    case "waiting":
      return (
        <Button
          icon="pause"
          disabled={busy}
          title={t.pause}
          onPress={() => onSave({ type: "pauseTicket", current })}
        />
      );
    case "blocked":
      return (
        <Button
          icon="play"
          disabled={busy}
          title={t.resume}
          onPress={() => onSave({ type: "resumeTicket", current })}
        />
      );
    default:
      return null;
  }
}

function suggestionLabel(
  question: NonNullable<Ticket["question"]>,
  value: string,
) {
  if (
    (question.isOutput || question.requestType === "decision") &&
    (value === "approve" || value === "reject" || value === "changes")
  ) {
    return t[value];
  }

  return value;
}

interface ReplyProps extends TicketActionProps {
  status: string;
}

function TicketReply({ ticket, status, onSave, busy }: ReplyProps) {
  const [comment, setComment] = useState("");
  const [choice, setChoice] = useState<string | null>(null);
  const { question } = ticket;
  const reply = { choice, comment };
  const valid = question ? canAnswer(question, reply) : !!comment.trim();

  function submit() {
    const current = revisionOf(ticket);
    if (question) {
      onSave({ type: "answerTicket", current, reply });
    } else {
      onSave({
        type: "comment",
        current,
        text: comment,
        position: ticket.position,
      });
    }
  }

  return (
    <>
      {question && (
        <View style={shared.panel}>
          <Text style={styles.question}>{status}</Text>
          <Text selectable style={shared.text}>
            {question.text}
          </Text>
          <View style={shared.wrap}>
            {question.suggestions.map((item) => (
              <Choice
                key={item}
                title={suggestionLabel(question, item)}
                selected={choice === item}
                onPress={() => setChoice(choice === item ? null : item)}
              />
            ))}
          </View>
        </View>
      )}
      <Field
        value={comment}
        onChangeText={setComment}
        placeholder={question ? t.answer : t.comment}
        multiline
        maxLength={ticketLimits.comment}
      />
      <Button
        primary
        title={question ? t.respond : t.comment}
        disabled={busy || !valid}
        onPress={submit}
      />
    </>
  );
}

interface TicketDetailsProps extends ReplyProps {
  agents: Summary["agents"];
  onBack: () => void;
  onEdit: () => void;
}

export function TicketDetails({
  ticket,
  status,
  agents,
  onBack,
  onEdit,
  onSave,
  busy,
}: TicketDetailsProps) {
  // The host sends only the tail of the activity log. Its absolute positions stay stable.
  const activity = ticket.activity
    .map((entry, index) => ({
      ...entry,
      position: ticket.position - ticket.activity.length + index,
    }))
    .reverse();

  return (
    <View style={shared.flex}>
      <Header title={"TASK-" + ticket.id} back={onBack}>
        {ticket.editable && (
          <Button title={t.edit} icon="edit-2" onPress={onEdit} />
        )}
      </Header>
      <ScrollView
        contentContainerStyle={shared.body}
        keyboardShouldPersistTaps="handled"
      >
        <Text style={shared.heading}>{ticket.title}</Text>
        <Owner agentId={ticket.agentId} agents={agents} />
        {!ticket.question && <Text style={shared.caption}>{status}</Text>}
        {!!ticket.description && (
          <Text selectable style={shared.text}>
            {ticket.description}
          </Text>
        )}
        <TicketAction ticket={ticket} busy={busy} onSave={onSave} />
        <TicketReply
          ticket={ticket}
          status={status}
          busy={busy}
          onSave={onSave}
        />
        {!!ticket.activity.length && (
          <Text style={shared.label}>{t.activity}</Text>
        )}
        {activity.map((entry) => (
          <View key={entry.position} style={shared.card}>
            <Text selectable style={shared.text}>
              {entry.text}
            </Text>
            <Text style={shared.caption}>
              {new Date(entry.at).toLocaleString()}
            </Text>
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  question: { ...shared.name, color: colors.peach },
});
