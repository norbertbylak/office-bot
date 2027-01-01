import { useRef, useState } from "react";
import {
  FlatList,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
} from "react-native";
import type {
  Action,
  DiscussionEntry,
  Summary,
  Ticket,
} from "@office-bot/shared";
import { canAnswer } from "../../../src/shared/work/decision";
import { revisionOf } from "../../../src/shared/work/revision";
import { ticketLimits } from "../../../src/shared/work/tickets";
import { t } from "../strings";
import { Button, Field, Header } from "../ui/Controls";
import { Markdown } from "../ui/Markdown";
import { shared } from "../ui/theme";
import { Comment } from "./Comment";
import { Entry, suggestionLabel, TicketContext } from "./Discussion";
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
      if (ticket.canResume === false) {
        return null;
      }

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

interface ReplyProps extends TicketActionProps {
  status: string;
  agents: Summary["agents"];
}

interface TicketReplyProps extends ReplyProps {
  onEditorLayout: (event: LayoutChangeEvent) => void;
  onFocus: () => void;
  onBlur: () => void;
}

function TicketReply({
  ticket,
  status,
  busy,
  onSave,
  agents,
  onEditorLayout,
  onFocus,
  onBlur,
}: TicketReplyProps) {
  const [comment, setComment] = useState("");
  const [choice, setChoice] = useState<string | null>(null);
  const { question } = ticket;
  if (!question) {
    return null;
  }
  const reply = { choice, comment };

  return (
    <>
      <View style={shared.panel}>
        <Text style={shared.accent}>{status}</Text>
        {question.isOutput && (
          <Text style={shared.heading}>
            {t.result} · {t.version} {ticket.outputVersion ?? 1}
          </Text>
        )}
        {question.agentId && (
          <Owner agentId={question.agentId} agents={agents} />
        )}
        <Markdown text={question.text} />
        {!!question.consultation?.reason && (
          <Markdown text={question.consultation.reason} />
        )}
        {question.suggestions.map((item) => (
          <Choice
            key={item}
            title={suggestionLabel(question, item)}
            selected={choice === item}
            onPress={() => setChoice(choice === item ? null : item)}
          />
        ))}
      </View>
      <View style={shared.stack} onLayout={onEditorLayout}>
        <Field
          style={styles.answer}
          onFocus={onFocus}
          onBlur={onBlur}
          value={comment}
          onChangeText={setComment}
          placeholder={t.answer}
          multiline
          maxLength={ticketLimits.reply}
        />
        <Button
          primary
          title={t.respond}
          disabled={busy || !canAnswer(question, reply)}
          onPress={() =>
            onSave({ type: "answerTicket", current: revisionOf(ticket), reply })
          }
        />
      </View>
    </>
  );
}

interface TicketDetailsProps extends ReplyProps {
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
  const list = useRef<FlatList<DiscussionEntry>>(null);
  const discussionTop = useRef(0);
  const editorTop = useRef(0);
  const [editing, setEditing] = useState(false);

  function revealEditor() {
    list.current?.scrollToOffset({
      offset: editorTop.current,
      animated: false,
    });
  }

  function focusEditor() {
    setEditing(true);
    revealEditor();
  }

  function measureEditor({ nativeEvent }: LayoutChangeEvent) {
    editorTop.current = nativeEvent.layout.y;
    if (editing) {
      revealEditor();
    }
  }

  return (
    <View style={shared.flex}>
      <Header title={"TASK-" + ticket.id} back={onBack}>
        {!!ticket.activity.length && (
          <Button
            compact
            title={t.latest}
            icon="message-square"
            onPress={() =>
              list.current?.scrollToOffset({ offset: discussionTop.current })
            }
          />
        )}
        {ticket.editable && (
          <Button compact title={t.edit} icon="edit-2" onPress={onEdit} />
        )}
      </Header>
      <FlatList
        ref={list}
        data={ticket.activity}
        // The keyboard can shrink the list after the initial focus scroll.
        onLayout={editing ? revealEditor : undefined}
        maintainVisibleContentPosition={
          editing ? undefined : { minIndexForVisible: 0 }
        }
        contentContainerStyle={styles.list}
        keyboardShouldPersistTaps="handled"
        keyExtractor={(entry, index) =>
          "reply" in entry
            ? "q" + entry.id
            : String(entry.at || ticket.position - index)
        }
        ListHeaderComponent={
          <View
            style={shared.body}
            onLayout={({ nativeEvent }) => {
              discussionTop.current = nativeEvent.layout.height;
            }}
          >
            <Text selectable style={shared.heading}>
              {ticket.title}
            </Text>
            <Owner agentId={ticket.agentId} agents={agents} />
            {!ticket.question && <Text style={shared.caption}>{status}</Text>}
            <TicketContext ticket={ticket} agents={agents} />
            {!!ticket.description && <Markdown text={ticket.description} />}
            <TicketAction ticket={ticket} busy={busy} onSave={onSave} />
            {ticket.question ? (
              <TicketReply
                key={ticket.question.id ?? ticket.version}
                agents={agents}
                ticket={ticket}
                status={status}
                onEditorLayout={measureEditor}
                onFocus={focusEditor}
                onBlur={() => setEditing(false)}
                busy={busy}
                onSave={onSave}
              />
            ) : (
              !ticket.approval && (
                <View onLayout={measureEditor}>
                  <Comment
                    agents={agents}
                    ticket={ticket}
                    busy={busy}
                    onSave={onSave}
                    onFocus={focusEditor}
                    onBlur={() => setEditing(false)}
                  />
                </View>
              )
            )}
            {!!ticket.activity.length && (
              <Text style={shared.label}>
                {t.activity} · {ticket.activity.length}
              </Text>
            )}
          </View>
        }
        renderItem={({ item }) => (
          <View style={styles.entry}>
            <Entry entry={item} agents={agents} />
          </View>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  list: { paddingBottom: 20 },
  answer: { maxHeight: 96 },
  entry: { ...shared.card, marginHorizontal: 20 },
});
