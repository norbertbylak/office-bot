import Feather from "@expo/vector-icons/Feather";
import { Sheet, Option } from "../ui/Sheet";
import { ChatSettings } from "../management/ChatSettings";
import { DetailContext } from "../ui/Controls";
import { useState, useContext } from "react";
import {
  StyleSheet,
  Text,
  View,
  ScrollView,
  Pressable,
  Keyboard,
} from "react-native";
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
  projectName?: string;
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
  projectName,
  conversation,
  drafts,
  extras,
  showExtras,
}: ComposerProps) {
  const key = `chat:${thread}` as const;
  const [saved, setDraft] = useDraft(drafts, key);
  const draft: Draft = saved ?? { text: "", id: "", locationId };
  const [page, setPage] = useState<"projects" | "model">();
  const context = useContext(DetailContext);
  const agent = agents.find((item) => item.id === agentId);
  const configurable = !!agent?.provider && !!context;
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
        <Sheet title={t.attachments} onClose={() => showExtras(false)}>
          <Uploads
            files={files}
            onChange={(files) => change({ files })}
            disabled={busy}
          />
          <Text style={shared.label}>{t.addTicket}</Text>
          <TicketPicker
            client={client}
            live={live}
            ids={tickets}
            onChange={(ticketIds) => change({ ticketIds })}
          />
          {hasDraft && (
            <Option
              danger
              icon="trash-2"
              title={t.discard}
              disabled={busy}
              onPress={() => {
                setDraft();
                setError("");
                showExtras(false);
              }}
            />
          )}
        </Sheet>
      )}
      {page && agentId && configurable && (
        <ChatSettings
          client={client}
          live={live}
          office={context.office}
          thread={thread}
          agentId={agentId}
          page={page}
          onClose={() => setPage(undefined)}
        />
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
        {!!count && (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            style={styles.assets}
          >
            {files.map((file) => (
              <Pressable
                key={
                  file.name +
                  ":" +
                  file.data.length +
                  ":" +
                  file.data.slice(-32)
                }
                style={styles.asset}
                disabled={busy}
                onPress={() =>
                  change({ files: files.filter((item) => item !== file) })
                }
                accessibilityRole="button"
                accessibilityLabel={t.remove + " " + file.name}
              >
                <Text style={shared.caption} numberOfLines={1}>
                  {file.name}
                </Text>
                <Feather name="x" size={14} color={colors.muted} />
              </Pressable>
            ))}
            {tickets.map((id) => (
              <Pressable
                key={id}
                style={styles.asset}
                disabled={busy}
                onPress={() =>
                  change({ ticketIds: tickets.filter((item) => item !== id) })
                }
                accessibilityRole="button"
                accessibilityLabel={t.remove + " TASK-" + id}
              >
                <Text style={shared.caption}>TASK-{id}</Text>
                <Feather name="x" size={14} color={colors.muted} />
              </Pressable>
            ))}
          </ScrollView>
        )}
        <Field
          style={styles.input}
          multiline
          placeholder={t.reply}
          editable={!busy}
          {...editor.input}
        />
        <View style={styles.bottom}>
          <Button
            compact
            title={t.attachments}
            icon="plus"
            disabled={busy}
            onPress={() => {
              Keyboard.dismiss();
              showExtras(true);
            }}
          />
          {configurable && (
            <Pressable
              style={styles.project}
              accessibilityRole="button"
              accessibilityLabel={t.selectProject}
              onPress={() => {
                Keyboard.dismiss();
                setPage("projects");
              }}
            >
              <Feather name="folder" color={colors.muted} size={18} />
              {!last && (
                <Text numberOfLines={1} style={[shared.caption, shared.shrink]}>
                  {projectName}
                </Text>
              )}
            </Pressable>
          )}
          <View style={shared.flex} />
          {configurable && (
            <Pressable
              style={styles.model}
              accessibilityRole="button"
              accessibilityLabel={t.model}
              onPress={() => {
                Keyboard.dismiss();
                setPage("model");
              }}
            >
              <Text style={styles.modelText} numberOfLines={1}>
                {agent.modelName ||
                  (agent.provider === "claude" ? "Claude" : "Codex")}
              </Text>
              <Feather name="chevron-down" size={14} color={colors.muted} />
            </Pressable>
          )}
          <Button
            primary
            compact
            icon={running ? "square" : "arrow-up"}
            title={running ? t.stop : sendLabel}
            disabled={disabled}
            onPress={() => void submit()}
          />
        </View>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  options: { maxHeight: 56 },
  composer: {
    padding: 6,
    marginHorizontal: 12,
    marginVertical: 7,
    backgroundColor: "#25282e",
    borderWidth: 1,
    borderColor: "#3c4047",
    borderRadius: 26,
  },
  bottom: { ...shared.row, gap: 0 },
  project: {
    ...shared.row,
    gap: 6,
    flexShrink: 1,
    maxWidth: "44%",
    minWidth: 40,
    minHeight: 44,
    paddingLeft: 6,
  },
  model: {
    ...shared.row,
    gap: 4,
    paddingRight: 12,
    flexShrink: 1,
    maxWidth: "48%",
    minHeight: 44,
  },
  modelText: {
    color: colors.ink,
    fontSize: 14,
    fontWeight: "500",
    flexShrink: 1,
  },
  input: {
    maxHeight: 106,
    paddingHorizontal: 11,
    paddingVertical: 8,
    textAlignVertical: "top",
    backgroundColor: "transparent",
    minHeight: 42,
    lineHeight: 22,
  },
  assets: { margin: 5, maxHeight: 42 },
  asset: {
    ...shared.row,
    maxWidth: 215,
    paddingHorizontal: 10,
    paddingVertical: 6,
    backgroundColor: colors.bg,
    borderRadius: 11,
    marginRight: 5,
  },
});
