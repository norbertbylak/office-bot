import { useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import type { Action, Summary, Ticket } from "@office-bot/shared";
import { canAnswer } from "../../../src/shared/work/decision";
import { revisionOf } from "../../../src/shared/work/revision";
import { ticketLimits } from "../../../src/shared/work/tickets";
import type { ChatTarget } from "../offices/routes";
import { t } from "../strings";
import { Button, Field, Header } from "../ui/Controls";
import { colors, shared } from "../ui/theme";
import { Choice, Owner } from "./TicketFields";

interface TicketActionProps {
  ticket: Ticket;
  busy: boolean;
  onSave: (action: Action, onAccepted?: () => void) => void;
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
  choice: string | null;
}

function TicketReply({ ticket, choice, onSave, busy }: ReplyProps) {
  const [comment, setComment] = useState("");

  const { question } = ticket;
  const reply = { choice, comment };
  const valid = question ? canAnswer(question, reply) : !!comment.trim();

  function submit() {
    const current = revisionOf(ticket);
    if (question) {
      onSave({ type: "answerTicket", current, reply });
    } else {
      onSave(
        {
          type: "comment",
          current,
          text: comment,
          position: ticket.position,
        },
        () => setComment((value) => (value === comment ? "" : value)),
      );
    }
  }

  return (
    <View style={styles.reply}>
      <Field
        style={styles.input}
        value={comment}
        onChangeText={setComment}
        placeholder={question ? t.answer : t.comment}
        multiline
        maxLength={ticketLimits.comment}
      />
      <Button
        primary
        icon="arrow-up"
        compact
        title={question ? t.respond : t.comment}
        disabled={busy || !valid}
        onPress={submit}
      />
    </View>
  );
}

interface TicketDetailsProps extends TicketActionProps {
  status: string;
  agents: Summary["agents"];
  onBack: () => void;
  onEdit: () => void;
  onChat: (target: ChatTarget) => void;
}

export function TicketDetails({
  ticket,
  status,
  agents,
  onBack,
  onEdit,
  onChat,
  onSave,
  busy,
}: TicketDetailsProps) {
  const { question } = ticket;
  const [choice, setChoice] = useState<string | null>(null);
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
          <Button title={t.edit} compact icon="edit-2" onPress={onEdit} />
        )}
      </Header>
      <ScrollView
        maintainVisibleContentPosition={{ minIndexForVisible: 0 }}
        keyboardDismissMode="on-drag"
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
        {!!ticket.chats.length && <Text style={shared.label}>{t.related}</Text>}
        {ticket.chats.map(({ thread, agentId, title }) => {
          const agent = agents.find((item) => item.id === agentId);

          return (
            agent && (
              <Button
                key={thread}
                icon="message-circle"
                title={[agent.name, title].filter(Boolean).join(" · ")}
                onPress={() => onChat({ agent, thread })}
              />
            )
          );
        })}
        <TicketAction ticket={ticket} busy={busy} onSave={onSave} />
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
      <TicketReply
        ticket={ticket}
        choice={choice}
        busy={busy}
        onSave={onSave}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  reply: {
    ...shared.row,
    paddingVertical: 6,
    paddingHorizontal: 12,
    alignItems: "flex-end",
  },
  input: { flex: 1, maxHeight: 108 },
  question: { ...shared.name, color: colors.peach },
});
