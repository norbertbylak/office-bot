import { useState } from "react";
import { explain } from "../strings";
import { type Drafts, replyKey, useDraft } from "../drafts";
import type { Submit } from "./useSubmission";
import { confirm } from "../ui/confirm";
import type { OfficeClient } from "@office-bot/client";
import { Files, Uploads } from "./Uploads";

import { ScrollView, StyleSheet, Text, View } from "react-native";
import type { Summary, Ticket } from "@office-bot/shared";
import { canAnswer } from "../../../src/shared/work/decision";
import { revisionOf } from "../../../src/shared/work/revision";
import { hasAgent, ticketLimits } from "../../../src/shared/work/tickets";
import { t } from "../strings";
import { Button, Field, Header } from "../ui/Controls";
import { colors, shared } from "../ui/theme";
import { Choice, Owner } from "./TicketFields";

interface TicketActionProps {
  ticket: Ticket;
  busy: boolean;
  onSave: Submit;
}

interface ActionProps extends TicketActionProps {
  onEdit: () => void;
}

function TicketAction({ ticket, busy, onSave, onEdit }: ActionProps) {
  const current = revisionOf(ticket);

  const scope = "TASK-" + ticket.id + " · " + ticket.title;
  if (
    ticket.status === "consulting" ||
    ticket.reportFailed ||
    ticket.revisionFailed
  ) {
    const recovery = ticket.revisionFailed ? "retryRevision" : "takeQuestion";
    const type = ticket.reportFailed ? "retryReport" : recovery;
    const title = {
      retryReport: t.report,
      retryRevision: t.revision,
      takeQuestion: t.take,
    }[type];

    return (
      <Button
        title={title}
        disabled={busy}
        onPress={() =>
          confirm(title, ticket.title, () => onSave({ type, current }))
        }
      />
    );
  }
  switch (ticket.status) {
    case "backlog":
      if (!hasAgent(ticket.agentId)) {
        return (
          <View style={shared.panel}>
            <Text style={shared.text}>{t.agentRequired}</Text>
            {ticket.editable && (
              <Button title={t.assignAgent} icon="user-plus" onPress={onEdit} />
            )}
          </View>
        );
      }

      return (
        <Button
          primary
          icon="play"
          disabled={busy}
          title={t.start}
          onPress={() =>
            confirm(scope, t.startWork, () =>
              onSave({ type: "queue", tickets: [current] }),
            )
          }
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
          onPress={() =>
            confirm(scope, t.pause, () =>
              onSave({ type: "pauseTicket", current }),
            )
          }
        />
      );
    case "blocked":
      return (
        <Button
          icon="play"
          disabled={busy}
          title={t.resume}
          onPress={() =>
            confirm(scope, t.startWork, () =>
              onSave({ type: "resumeTicket", current }),
            )
          }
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
  drafts: Drafts;
  office: string;
  agents: Summary["agents"];
}

function TicketReply({
  ticket,
  status,
  onSave,
  busy,
  drafts,
  office,
  agents,
}: ReplyProps) {
  const key = replyKey(ticket);
  const [saved, save] = useDraft(drafts, key);
  const { comment, choice, uploads, recipient } = saved ?? {
    comment: "",
    choice: null,
  };
  const { question } = ticket;
  const reply = { choice, comment };
  const target = agents.find((a) => a.id === recipient);
  const valid = question
    ? canAnswer(question, {
        ...reply,
        files: uploads?.map((file, id) => ({ name: file.name, id })),
      })
    : !!comment.trim() && (!recipient || !!target);
  const scope = office + " · TASK-" + ticket.id + " · " + ticket.title;

  function submit() {
    const current = revisionOf(ticket);
    if (question) {
      const send = () =>
        onSave({ type: "answerTicket", current, reply, files: uploads }, key);
      if (question.isOutput || question.requestType === "decision") {
        confirm(
          scope,
          t.decision +
            "\n" +
            suggestionLabel(question, choice ?? "") +
            "\n" +
            comment,
          send,
        );
      } else {
        send();
      }
    } else {
      const send = () =>
        onSave(
          {
            type: "comment",
            current,
            text: target ? "@" + target.name + " " + comment : comment,
            position: ticket.position,
            ...(target && {
              mentions: [{ start: 0, agentId: target.id, name: target.name }],
              recipientId: target.id,
            }),
          },
          key,
        );
      if (target) {
        confirm(scope, t.address + " · " + target.name + "\n" + comment, send);
      } else {
        send();
      }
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
                onPress={() =>
                  save({
                    ...saved,
                    comment,
                    choice: choice === item ? null : item,
                  })
                }
              />
            ))}
          </View>
        </View>
      )}
      {!question && ticket.canAddress && (
        <View style={shared.wrap}>
          {agents.map((agent) => (
            <Choice
              key={agent.id}
              title={"@" + agent.name}
              selected={recipient === agent.id}
              onPress={() =>
                save({
                  ...saved,
                  comment,
                  choice,
                  recipient: recipient === agent.id ? undefined : agent.id,
                })
              }
            />
          ))}
        </View>
      )}
      {question?.requestType === "materials" && question.id !== undefined && (
        <Uploads
          files={uploads}
          onChange={(files) => save({ ...reply, uploads: files })}
        />
      )}
      <Field
        value={comment}
        onChangeText={(text) => save({ ...saved, choice, comment: text })}
        placeholder={question ? t.answer : t.comment}
        multiline
        maxLength={ticketLimits.comment}
      />
      {saved && <Button title={t.discard} onPress={() => save()} />}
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
  client: OfficeClient;
  onBack: () => void;
  onEdit: () => void;
}

export function TicketDetails({
  ticket,
  status,
  agents,
  onBack,
  onEdit,
  client,
  drafts,
  office,
  onSave,
  busy,
}: TicketDetailsProps) {
  const [failure, setFailure] = useState("");
  async function showFolder() {
    try {
      const { revision } = await client.management();
      await client.manage(
        { type: "showTicketFolder", id: ticket.id },
        revision,
      );
      setFailure("");
    } catch (error) {
      setFailure(explain(error));
    }
  }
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
        {ticket.worktree && (
          <Button
            title={t.folder}
            disabled={busy}
            onPress={() =>
              confirm(t.folder, "TASK-" + ticket.id, () => void showFolder())
            }
          />
        )}
        {!!failure && <Text style={shared.error}>{failure}</Text>}
        <TicketAction
          onEdit={onEdit}
          ticket={ticket}
          busy={busy}
          onSave={onSave}
        />
        {!!ticket.files?.length && (
          <Files files={ticket.files} client={client} owner={ticket.id} />
        )}
        {(ticket.question || ticket.canComment !== false) && (
          <TicketReply
            drafts={drafts}
            office={office}
            agents={agents}
            ticket={ticket}
            status={status}
            busy={busy}
            onSave={onSave}
          />
        )}
        {ticket.canDelete === false && (
          <Text style={shared.caption}>{t.locked}</Text>
        )}
        <Button
          title={t.remove}
          icon="trash-2"
          disabled={busy || ticket.canDelete === false}
          onPress={() =>
            confirm(
              office + " · TASK-" + ticket.id,
              ticket.title + "\n" + t.removeTicket,
              () =>
                onSave({
                  type: "deleteTicket",
                  current: revisionOf(ticket),
                  position: ticket.position,
                }),
              true,
            )
          }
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
