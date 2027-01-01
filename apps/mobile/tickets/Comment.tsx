import { useState } from "react";
import { Text, View } from "react-native";
import type { Action, Summary, Ticket } from "@office-bot/shared";
import {
  editMentions,
  endOf,
  type Mention,
} from "../../../src/shared/office/mentions";
import { messageRecipient } from "../../../src/shared/work/decision";
import { revisionOf } from "../../../src/shared/work/revision";
import { ticketLimits } from "../../../src/shared/work/tickets";
import { t } from "../strings";
import { Button, Field } from "../ui/Controls";
import { shared } from "../ui/theme";

interface CommentProps {
  ticket: Ticket;
  agents: Summary["agents"];
  busy: boolean;
  onFocus: () => void;
  onBlur: () => void;
  onSave: (action: Action) => void;
}

export function Comment({
  ticket,
  agents,
  busy,
  onSave,
  onFocus,
  onBlur,
}: CommentProps) {
  const [text, setText] = useState("");
  const [mentions, setMentions] = useState<Mention[]>([]);
  const [selection, setSelection] = useState({ start: 0, end: 0 });
  const [cursor, setCursor] = useState<number>();
  const token =
    selection.start === selection.end
      ? text
          .slice(0, selection.start)
          .match(/(?:^|[^\p{L}\p{N}_@])@([\p{L}\p{M}\d_-]*)$/u)?.[1]
      : undefined;
  const options =
    token === undefined || !ticket.canMessage
      ? []
      : agents.filter(
          (agent) =>
            text.length - token.length + agent.name.length <=
              ticketLimits.comment &&
            agent.name.toLowerCase().includes(token.toLowerCase()),
        );
  const target = messageRecipient(text, mentions);
  const unavailable =
    target &&
    (!ticket.canMessage ||
      !agents.some(
        (agent) => agent.id === target.agentId && agent.name === target.name,
      ));
  const recipient = target && !unavailable ? target : undefined;
  const title = recipient
    ? (ticket.status === "running" ? t.queueTo : t.sendTo) +
      " @" +
      recipient.name
    : t.comment;

  function change(value: string) {
    // Use the pre-edit range to distinguish a paste over a selected name
    // from an edit after it. Never infer identity from the resulting text.
    const caret = Math.max(0, selection.end + value.length - text.length);
    const intact = mentions.filter(
      (item) => selection.start >= endOf(item) || selection.end <= item.start,
    );
    setMentions(
      editMentions(text, value, caret, intact).filter((item) =>
        value.startsWith("@" + item.name, item.start),
      ),
    );
    setCursor(undefined);
    setText(value);
  }

  function pick(agent: Summary["agents"][number]) {
    if (token === undefined) {
      return;
    }
    const start = selection.start - token.length - 1;
    const suffix = text.slice(selection.end);
    const space =
      !/^\s/.test(suffix) &&
      text.length - token.length + agent.name.length < ticketLimits.comment;
    const prefix = text.slice(0, start) + "@" + agent.name + (space ? " " : "");
    const next = prefix + suffix;
    const updated = editMentions(text, next, prefix.length, mentions).filter(
      (item) => item.start !== start,
    );
    updated.push({ start, name: agent.name, agentId: agent.id });
    setMentions(updated.sort((a, b) => a.start - b.start));
    setText(next);
    setSelection({ start: prefix.length, end: prefix.length });
    setCursor(prefix.length);
  }

  function submit() {
    if (busy || !text.trim() || unavailable) {
      return;
    }
    onSave({
      type: "comment",
      current: revisionOf(ticket),
      position: ticket.position,
      text,
      ...(mentions.length && { mentions }),
      ...(recipient && { recipientId: recipient.agentId }),
    });
  }

  return (
    <View style={shared.stack}>
      <Text style={shared.caption}>
        {ticket.canMessage ? t.hint : t.noteOnly}
      </Text>
      <Field
        multiline
        onFocus={onFocus}
        onBlur={onBlur}
        editable={!busy}
        placeholder={t.comment}
        maxLength={ticketLimits.comment}
        value={text}
        selection={
          cursor === undefined ? undefined : { start: cursor, end: cursor }
        }
        onChangeText={change}
        onSelectionChange={({ nativeEvent }) => {
          setSelection(nativeEvent.selection);
          setCursor(undefined);
        }}
      />
      {options.map((agent) => (
        <Button
          key={agent.id}
          title={
            "@" + agent.name + (agent.jobTitle ? " · " + agent.jobTitle : "")
          }
          onPress={() => pick(agent)}
        />
      ))}
      {target && (
        <>
          {!!unavailable && <Text style={shared.error}>{t.notAvailable}</Text>}
          <Button
            title={t.remove}
            icon="x"
            onPress={() =>
              setMentions(mentions.filter((item) => item !== target))
            }
          />
        </>
      )}
      <Button
        primary
        title={title}
        disabled={busy || !text.trim() || !!unavailable}
        onPress={submit}
      />
    </View>
  );
}
