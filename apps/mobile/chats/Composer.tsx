import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { randomUUID } from "expo-crypto";
import { File } from "expo-file-system";
import { getDocumentAsync } from "expo-document-picker";
import type { OfficeClient } from "@office-bot/client";
import { maxUploadBytes, type Conversation } from "@office-bot/shared";
import type { Live } from "../data";
import { explain, t } from "../strings";
import { Button, Field } from "../ui/Controls";
import { colors, shared } from "../ui/theme";

export type Draft = Omit<Parameters<OfficeClient["send"]>[0], "thread">;

interface ComposerProps {
  client: OfficeClient;
  live: Live;
  agentId: string;
  thread: string;
  locationId: string;
  conversation?: Conversation;
  onSent: () => void;
  drafts: Map<string, Draft>;
}

export function Composer({
  client,
  live,
  agentId,
  thread,
  locationId,
  conversation,
  onSent,
  drafts,
}: ComposerProps) {
  const [draft, setDraft] = useState<Draft>(
    () =>
      drafts.get(thread) ?? { agentId, text: "", id: randomUUID(), locationId },
  );
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const last = conversation?.turns.at(-1);
  const running = last?.status === "running";
  const hasDraft = !!(draft.text || draft.file);
  const moved = hasDraft && draft.locationId !== locationId;
  const canSend = !moved && !!(draft.text.trim() || draft.file);
  const disabled =
    busy || !conversation || live.status !== "online" || (!running && !canSend);

  function change(
    text: string,
    file?: Draft["file"],
    destination = hasDraft ? draft.locationId : locationId,
  ) {
    const next = {
      agentId,
      text,
      file,
      locationId: destination,
      id: randomUUID(),
    };
    drafts.set(thread, next);
    setDraft(next);
  }

  function confirmDestination() {
    change(draft.text, draft.file, locationId);
    setError("");
  }

  async function attach() {
    setBusy(true);
    try {
      const result = await getDocumentAsync({ copyToCacheDirectory: true });
      const asset = result.assets?.[0];
      if (!asset) {
        return;
      }
      const file = new File(asset.uri);
      if (file.size > maxUploadBytes) {
        setError(t.fileSize);

        return;
      }
      const data = await file.base64();
      change(draft.text, { name: asset.name, data });
      setError("");
    } catch (error) {
      setError(explain(error));
    } finally {
      setBusy(false);
    }
  }

  async function submit() {
    if (disabled) {
      return;
    }
    setBusy(true);
    setError("");
    try {
      if (running) {
        await client.stop(agentId, thread, last.id);
      } else {
        await client.send({ ...draft, agentId, thread });
        if (drafts.get(thread)?.id === draft.id) {
          drafts.delete(thread);
        }
        setDraft({ agentId, text: "", id: randomUUID(), locationId });
        onSent();
      }
    } catch (error) {
      setError(explain(error));
    } finally {
      live.refresh();
      setBusy(false);
    }
  }

  return (
    <>
      {!!error && <Text style={shared.error}>{error}</Text>}
      {moved && (
        <View style={shared.panel}>
          <Text style={shared.text}>{t.moved}</Text>
          <Button
            title={t.useLocation}
            disabled={busy}
            onPress={confirmDestination}
          />
        </View>
      )}
      {draft.file && (
        <Pressable
          style={styles.file}
          accessibilityRole="button"
          accessibilityLabel={t.removeFile + " · " + draft.file.name}
          disabled={busy}
          onPress={() => change(draft.text)}
        >
          <Text
            numberOfLines={1}
            ellipsizeMode="middle"
            style={[shared.caption, shared.flex]}
          >
            {draft.file.name}
          </Text>
          <Text style={shared.heading}>×</Text>
        </Pressable>
      )}
      <View style={styles.composer}>
        <Button
          title={t.attach}
          icon="paperclip"
          compact
          disabled={busy}
          onPress={() => void attach()}
        />
        <Field
          style={styles.input}
          multiline
          placeholder={t.reply}
          value={draft.text}
          editable={!busy}
          maxLength={20000}
          onChangeText={(text) => change(text, draft.file)}
        />
        <Button
          primary
          compact
          icon={running ? "square" : "arrow-up"}
          title={running ? t.stop : t.send}
          disabled={disabled}
          onPress={() => void submit()}
        />
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  file: { ...shared.row, marginHorizontal: 18, minHeight: 40 },
  composer: {
    ...shared.row,
    alignItems: "flex-end",
    gap: 0,
    padding: 2,
    marginHorizontal: 12,
    marginVertical: 4,
    backgroundColor: colors.panel,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 22,
  },
  input: {
    flex: 1,
    maxHeight: 108,
    lineHeight: 21,
    paddingHorizontal: 6,
    textAlignVertical: "center",
  },
});
