import { useState } from "react";
import { StyleSheet, Text, View, ScrollView } from "react-native";
import { randomUUID } from "expo-crypto";
import { Uploads } from "../tickets/Uploads";
import { Choice } from "../tickets/TicketFields";
import { editMentions } from "../../../src/shared/office/mentions";
import type { OfficeClient } from "@office-bot/client";
import { type Summary, type Conversation } from "@office-bot/shared";
import type { Live } from "../data";
import { explain, t } from "../strings";
import { Button, Field } from "../ui/Controls";
import { colors, shared } from "../ui/theme";

import { useDraft, type Drafts, type ChatDraft as Draft } from "../drafts";
import { RemoteError } from "@office-bot/shared";

interface ComposerProps {
  client: OfficeClient;
  live: Live;
  agentId?: string;
  agents: Summary["agents"];
  thread: string;
  locationId: string;
  conversation?: Conversation;
  drafts: Drafts;
  extras: boolean;
  showExtras: (value: boolean) => void;
}

export function Composer({
  client,
  live,
  agentId,
  agents,
  thread,
  locationId,
  conversation,
  drafts,
  extras,
  showExtras,
}: ComposerProps) {
  const key = `chat:${thread}` as const;
  const [saved, setDraft] = useDraft(drafts, key);
  const draft: Draft = saved ?? { text: "", id: "", locationId };
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const last = conversation?.turns.at(-1);
  const running = last?.status === "running";
  const [ticket, setTicket] = useState("");
  const files = draft.files ?? [];
  const tickets = draft.ticketIds ?? [];
  const count = files.length + tickets.length;
  const hasDraft = !!(draft.text || count);
  const moved = hasDraft && draft.locationId !== locationId;
  const canSend = !moved && !!(draft.text.trim() || count);
  const sendLabel = draft.uncertain ? t.retry : t.send;
  const disabled =
    busy ||
    !agentId ||
    !conversation ||
    live.status !== "online" ||
    (!running && !canSend);

  function change(patch: Partial<Draft>) {
    const next = {
      ...draft,
      locationId: hasDraft ? draft.locationId : locationId,
      ...patch,
      uncertain: false,
      id: randomUUID(),
    };
    setError("");
    setDraft(next);
  }
  function mention(agent: Summary["agents"][number]) {
    const prefix = draft.text.trimEnd() + (draft.text.trim() ? " " : "");
    const text = prefix + "@" + agent.name + " ";
    change({
      text,
      mentions: [
        ...(draft.mentions ?? []),
        { start: prefix.length, name: agent.name, agentId: agent.id },
      ],
    });
    showExtras(false);
  }
  function reference() {
    const number = Number(ticket);
    if (
      !Number.isSafeInteger(number) ||
      number < 1 ||
      tickets.includes(number) ||
      tickets.length >= 12
    ) {
      setError(t.invalid);

      return;
    }
    change({ ticketIds: [...tickets, number] });
    setTicket("");
  }
  async function submit() {
    if (disabled || !agentId) {
      return;
    }
    setBusy(true);
    setError("");
    try {
      if (running) {
        await client.stop(agentId, thread, last.id);
      } else {
        const { uncertain, ...message } = draft;
        setDraft({ ...message, uncertain: true });
        await drafts.flush();
        if (!uncertain || !(await client.received(message.id, "turn"))) {
          await client.send({ ...message, agentId, thread });
        }
        if (drafts.get(key)?.id === draft.id) {
          showExtras(false);
          setDraft();
        }
      }
    } catch (error) {
      if (!(error instanceof RemoteError && error.reason === "offline")) {
        if (!running && drafts.get(key)?.id === draft.id) {
          setDraft({ ...draft, uncertain: false });
        }
        setError(explain(error));
      } else if (running) {
        setError(t.unknown);
      }
    } finally {
      live.refresh();
      setBusy(false);
    }
  }

  return (
    <>
      {!!error && <Text style={shared.error}>{error}</Text>}
      {draft.uncertain && <Text style={shared.error}>{t.unknown}</Text>}
      {hasDraft && (
        <Button
          title={t.discard}
          icon="trash-2"
          disabled={busy}
          onPress={() => {
            setDraft();
            setError("");
          }}
        />
      )}
      {moved && (
        <View style={shared.panel}>
          <Text style={shared.text}>{t.moved}</Text>
          <Button
            title={t.useLocation}
            disabled={busy || !conversation || live.status !== "online"}
            onPress={() => change({ locationId })}
          />
        </View>
      )}
      {extras && (
        <ScrollView
          style={styles.extras}
          contentContainerStyle={shared.body}
          keyboardShouldPersistTaps="handled"
        >
          <Uploads
            files={files}
            onChange={(files) => change({ files })}
            disabled={busy}
          />
          <View style={shared.row}>
            <Field
              style={shared.flex}
              keyboardType="number-pad"
              placeholder="TASK-"
              value={ticket}
              onChangeText={setTicket}
            />
            <Button
              title={t.add}
              onPress={reference}
              disabled={busy || !ticket.trim()}
            />
          </View>
          <View style={shared.wrap}>
            {tickets.map((id) => (
              <Button
                key={id}
                title={"TASK-" + id}
                icon="x"
                onPress={() =>
                  change({ ticketIds: tickets.filter((item) => item !== id) })
                }
              />
            ))}
          </View>
          <View style={shared.wrap}>
            {agents.map((agent) => (
              <Choice
                key={agent.id}
                title={"@" + agent.name}
                selected={false}
                onPress={() => mention(agent)}
              />
            ))}
          </View>
        </ScrollView>
      )}
      <View style={styles.composer}>
        <Button
          title={count ? String(count) : t.attach}
          icon={extras ? "x" : "paperclip"}
          compact={!count}
          disabled={busy}
          onPress={() => showExtras(!extras)}
        />
        <Field
          style={styles.input}
          multiline
          placeholder={t.reply}
          value={draft.text}
          editable={!busy}
          maxLength={20000}
          onChangeText={(text) => {
            let end = text.length;
            while (
              end > 0 &&
              end > text.length - draft.text.length &&
              text[end - 1] ===
                draft.text[end - 1 - text.length + draft.text.length]
            ) {
              end--;
            }
            change({
              text,
              mentions: editMentions(draft.text, text, end, draft.mentions),
            });
          }}
        />
        <Button
          primary
          compact
          icon={running ? "square" : "arrow-up"}
          title={running ? t.stop : sendLabel}
          disabled={disabled}
          onPress={() => void submit()}
        />
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  extras: { maxHeight: 230 },
  composer: {
    ...shared.row,
    gap: 0,
    padding: 4,
    marginHorizontal: 12,
    marginVertical: 10,
    backgroundColor: colors.panel,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 22,
  },
  input: {
    flex: 1,
    maxHeight: 156,
    paddingHorizontal: 6,
    textAlignVertical: "center",
  },
});
