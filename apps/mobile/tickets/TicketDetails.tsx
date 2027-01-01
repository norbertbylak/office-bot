import { useState } from "react";
import { Modal, ScrollView, StyleSheet, Text, View } from "react-native";
import type { OfficeClient } from "@office-bot/client";
import type { Action, Summary, Ticket } from "@office-bot/shared";
import { canAnswer } from "../../../src/shared/work/decision";
import { revisionOf } from "../../../src/shared/work/revision";
import { ticketLimits } from "../../../src/shared/work/tickets";
import { t } from "../strings";
import { Button, Field, Header } from "../ui/Controls";
import { colors, shared } from "../ui/theme";
import { Choice, Owner, requestLabel } from "./TicketFields";
import { Attach, TicketFiles, useUploads } from "./TicketFiles";

interface ReplyProps {
  ticket: Ticket;
  busy: boolean;
  onSave: (action: Action) => void;
}

type Question = NonNullable<Ticket["question"]>;

function consequence(question: Question, choice: string | null) {
  if (choice === "reject") {
    return question.workflow ? t.cancelFlow : t.block;
  }
  if (choice === "approve" && question.isOutput) {
    return question.workflow ? t.advance : t.complete;
  }

  return choice === "changes" ? t.revise : t.returnAgent;
}

function TicketReply({
  ticket,
  busy,
  onSave,
  question,
}: ReplyProps & { question?: Question }) {
  const [comment, setComment] = useState("");
  const [choice, setChoice] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);
  const draft = useUploads();
  const decision = question?.isOutput || question?.requestType === "decision";
  const reply = { choice, comment };
  const valid = question
    ? canAnswer(question, {
        ...reply,
        files: draft.files,
      })
    : !!comment.trim();
  const disabled = busy || draft.busy || !valid;
  const required = question?.isOutput && choice === "changes";
  const label = (item: string) =>
    decision && (item === "approve" || item === "reject" || item === "changes")
      ? t[item]
      : item;
  const submitLabel = decision && choice ? label(choice) : t.respond;
  const title = question ? submitLabel : t.comment;
  const effect = decision && choice ? consequence(question, choice) : "";

  function submit() {
    if (disabled) {
      return;
    }
    setConfirm(false);
    const current = revisionOf(ticket);
    if (question) {
      onSave({
        type: "answerTicket",
        current,
        question: question.id,
        reply,
        ...draft.payload,
      });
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
      {!!question?.suggestions.length && (
        <View style={shared.wrap}>
          {question.suggestions.map((item) => (
            <Choice
              key={item}
              title={label(item)}
              selected={choice === item}
              onPress={() => setChoice(choice === item ? null : item)}
            />
          ))}
        </View>
      )}
      {!!effect && <Text style={styles.accent}>{effect}</Text>}
      {required && <Text style={shared.name}>{t.required}</Text>}
      <Field
        value={comment}
        onChangeText={setComment}
        placeholder={question ? t.answer : t.comment}
        multiline
        maxLength={ticketLimits.comment}
      />
      {question?.acceptsFiles && <Attach draft={draft} busy={busy} />}
      {question?.requestType === "materials" && !question.acceptsFiles && (
        <Text style={shared.error}>{t.noChat}</Text>
      )}
      <Button
        primary
        title={title}
        disabled={disabled}
        onPress={() =>
          decision && (choice === "approve" || choice === "reject")
            ? setConfirm(true)
            : submit()
        }
      />
      {confirm && (
        <Modal transparent onRequestClose={() => setConfirm(false)}>
          <View style={styles.overlay}>
            <View style={shared.panel}>
              <Text style={shared.heading}>
                {title} · TASK-{ticket.id}
              </Text>
              <Text style={shared.name}>
                {ticket.title} · v{question?.outputVersion ?? ticket.version}
              </Text>
              <Text style={shared.text}>{effect}</Text>
              <Button
                primary
                title={
                  choice === "approve" ? t.confirmApprove : t.confirmReject
                }
                disabled={disabled}
                onPress={submit}
              />
              <Button title={t.cancel} onPress={() => setConfirm(false)} />
            </View>
          </View>
        </Modal>
      )}
    </>
  );
}

function operationLabel({ operation, waitingOn }: Ticket) {
  if (operation === "pauseTicket") {
    return t.pause;
  }
  if (waitingOn.length) {
    return t.enqueue;
  }

  return operation === "queue" ? t.start : t.resume;
}

interface TicketDetailsProps extends ReplyProps {
  client: OfficeClient;
  status: string;
  agents: Summary["agents"];
  onBack: () => void;
  onEdit: () => void;
}

export function TicketDetails({
  ticket,
  client,
  status,
  agents,
  onBack,
  onEdit,
  onSave,
  busy,
}: TicketDetailsProps) {
  const [opened] = useState(ticket.version);
  const [discussion, setDiscussion] = useState(false);
  const { question, result, operation, reason } = ticket;
  const reviewed = ticket.answers.findLast((item) => item.outputVersion);
  const current = revisionOf(ticket);
  const author = (id: string | null) =>
    id === null ? t.me : (agents.find((item) => item.id === id)?.name ?? id);
  const activity = ticket.activity
    .filter((entry) => question || entry.at !== result?.at)
    .reverse();
  const hasDiscussion = !!(
    activity.length ||
    ticket.answers.length ||
    (question && ticket.canComment)
  );
  const files = (
    <TicketFiles client={client} ticket={ticket.id} files={ticket.files} />
  );

  return (
    <View style={shared.flex}>
      <Header title={"TASK-" + ticket.id} subtitle={status} back={onBack}>
        {ticket.editable && (
          <Button
            title={t.edit}
            icon="edit-2"
            onPress={onEdit}
            disabled={busy}
          />
        )}
      </Header>
      <ScrollView
        key={ticket.version}
        contentContainerStyle={shared.body}
        keyboardShouldPersistTaps="handled"
      >
        <Text style={shared.heading}>{ticket.title}</Text>
        {opened !== ticket.version && question && (
          <Text accessibilityRole="alert" style={styles.accent}>
            {t.updated}
          </Text>
        )}
        {!question && <Owner agentId={ticket.agentId} agents={agents} />}
        {hasDiscussion && (
          <Button
            title={discussion ? t.hideDiscussion : t.activity}
            icon="message-square"
            onPress={() => setDiscussion(!discussion)}
          />
        )}
        {hasDiscussion && discussion && (
          <View style={shared.panel}>
            {question && ticket.canComment && (
              <TicketReply ticket={ticket} busy={busy} onSave={onSave} />
            )}
            {ticket.answers
              .slice()
              .reverse()
              .map((answer) => (
                <View style={shared.card} key={answer.id}>
                  <Text style={shared.name}>{author(answer.agentId)}</Text>
                  <Text selectable style={shared.text}>
                    {answer.text}
                  </Text>
                  <Text selectable style={styles.accent}>
                    {[answer.choice, answer.comment].filter(Boolean).join(" ")}
                  </Text>
                  <TicketFiles
                    client={client}
                    ticket={ticket.id}
                    files={answer.files}
                  />
                </View>
              ))}
            {activity.map((entry) => (
              <View key={entry.at} style={shared.card}>
                <Text style={shared.caption}>
                  {author(entry.authorId)} ·{" "}
                  {new Date(entry.at).toLocaleString()}
                </Text>
                <Text selectable style={shared.text}>
                  {entry.text ||
                    (entry.kind === "pause" ? t.paused : t.assignment)}
                </Text>
              </View>
            ))}
          </View>
        )}
        {question && (
          <>
            <View style={shared.panel}>
              <Text style={styles.accent}>
                {requestLabel(question)} · {author(question.agentId)} · v
                {question.outputVersion ?? ticket.version}
              </Text>
              {files}
              <Text selectable style={shared.text}>
                {question.text}
              </Text>
            </View>
            <TicketReply
              ticket={ticket}
              question={question}
              busy={busy}
              onSave={onSave}
            />
          </>
        )}
        {!question && (
          <>
            {reviewed && (
              <View style={shared.panel}>
                <Text style={styles.accent}>
                  {t.result} · {author(reviewed.agentId)} · v
                  {reviewed.outputVersion}
                </Text>
                <Text selectable style={shared.text}>
                  {reviewed.text}
                </Text>
              </View>
            )}
            {!reviewed && result && (
              <View style={shared.panel}>
                <Text style={styles.accent}>
                  {t.result} · {author(result.authorId)} ·{" "}
                  {new Date(result.at).toLocaleString()}
                </Text>
                <Text selectable style={shared.text}>
                  {result.text}
                </Text>
              </View>
            )}
            {files}
          </>
        )}
        {reason && !question && <Text style={shared.caption}>{t[reason]}</Text>}
        {!!ticket.waitingOn.length && (
          <Text style={styles.accent}>
            {t.waitingOn}{" "}
            {ticket.waitingOn.map((id) => "TASK-" + id).join(", ")}
          </Text>
        )}
        {operation && (
          <Button
            primary={operation !== "pauseTicket"}
            icon={operation === "pauseTicket" ? "pause" : "play"}
            disabled={busy}
            title={operationLabel(ticket)}
            onPress={() =>
              onSave(
                operation === "queue"
                  ? { type: operation, tickets: [current] }
                  : { type: operation, current },
              )
            }
          />
        )}
        {!!ticket.description && (
          <View style={styles.description}>
            <Text style={shared.label}>{t.description}</Text>
            <Text selectable style={shared.text}>
              {ticket.description}
            </Text>
          </View>
        )}
        {!question && ticket.canComment && (
          <TicketReply ticket={ticket} busy={busy} onSave={onSave} />
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  accent: { ...shared.name, color: colors.peach },
  overlay: {
    ...shared.flex,
    justifyContent: "center",
    padding: 24,
    backgroundColor: "#000a",
  },
  description: { gap: 6 },
});
