import { useDraft, type Drafts, replyKey } from "../drafts";
import type { Submit } from "./useSubmission";
import { useMentionEditor } from "../ui/useMentionEditor";
import { Text, View } from "react-native";
import type { Summary, Ticket } from "@office-bot/shared";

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
  onSave: Submit;
  drafts: Drafts;
}

export function Comment({
  ticket,
  agents,
  busy,
  onSave,
  drafts,
  onFocus,
  onBlur,
}: CommentProps) {
  const key = replyKey({ ...ticket, question: undefined });
  const [draft, setDraft] = useDraft(drafts, key);
  const { comment: text, mentions = [] } = draft ?? { comment: "" };
  const editor = useMentionEditor({
    text,
    mentions,
    limit: ticketLimits.comment,
    agents: ticket.canMessage ? agents : [],
    update: (comment, mentions) =>
      setDraft({ comment, choice: null, mentions }),
  });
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

  function submit() {
    if (busy || !text.trim() || unavailable) {
      return;
    }
    onSave(
      {
        type: "comment",
        current: revisionOf(ticket),
        position: ticket.position,
        text,
        ...(mentions.length && { mentions }),
        ...(recipient && { recipientId: recipient.agentId }),
      },
      key,
    );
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
        {...editor.input}
      />
      {editor.suggestions}
      {target && (
        <>
          {!!unavailable && <Text style={shared.error}>{t.notAvailable}</Text>}
          <Button
            title={t.unaddress}
            icon="x"
            onPress={() =>
              setDraft({
                comment: text,
                choice: null,
                mentions: mentions.filter((item) => item !== target),
              })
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
