import { useState } from "react";
import { StyleSheet, Text, View, ScrollView } from "react-native";
import { randomUUID } from "expo-crypto";
import { Uploads } from "../tickets/Uploads";
import { TicketPicker } from "../tickets/TicketPicker";
import { useMentionEditor } from "../ui/useMentionEditor";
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
  onSent?: () => void;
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
  onSent,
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
  const editor = useMentionEditor({
    text: draft.text,
    mentions: draft.mentions,
    limit: 20000,
    agents,
    update: (text, mentions) => change({ text, mentions }),
  });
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
          onSent?.();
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
          <Uploads
            files={files}
            onChange={(files) => change({ files })}
            disabled={busy}
          />
          <TicketPicker
            client={client}
            live={live}
            ids={tickets}
            onChange={(ticketIds) => change({ ticketIds })}
          />
        </ScrollView>
      )}
      {!!editor.suggestions.length && (
        <ScrollView
          horizontal
          keyboardShouldPersistTaps="handled"
          style={styles.options}
        >
          {editor.suggestions}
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
          editable={!busy}
          {...editor.input}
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
  options: { maxHeight: 56 },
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
    maxHeight: 108,
    paddingHorizontal: 6,
    textAlignVertical: "center",
  },
});
