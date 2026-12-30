import { useCallback, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  ScrollView,
  Text,
  View,
} from "react-native";
import { randomUUID } from "expo-crypto";
import { File } from "expo-file-system";
import { getDocumentAsync } from "expo-document-picker";
import type { OfficeClient } from "@office-bot/client";
import {
  maxUploadBytes,
  type Conversation,
  type Summary,
} from "@office-bot/shared";
import { useLive, type Live } from "./data";
import { Avatar, Button, Field, Header, c, s } from "./ui";
import { explain, t } from "./strings";

type Agent = Summary["agents"][number];
interface Props {
  client: OfficeClient;
  live: Live;
  summary: Summary;
  drafts: Map<string, Draft>;
}
type Selected = Pick<Conversation, "thread" | "location"> & { agent: Agent };
export interface Draft {
  text: string;
  id: string;
  locationId: string;
  file?: { name: string; data: string };
}

function useEarlier<T extends { id: string }>(
  recent: T[],
  more: boolean,
  load: (before: string) => Promise<{ rows: T[]; more: boolean }>,
) {
  const [older, setOlder] = useState<T[]>([]);
  const [busy, setBusy] = useState(false);
  const [end, setEnd] = useState(false);
  const [error, setError] = useState("");
  const seen = new Set<string>();
  const rows = [...recent, ...older].filter((row) => {
    if (seen.has(row.id)) return false;
    seen.add(row.id);
    return true;
  });
  async function next() {
    const cursor = rows.at(-1)?.id;
    if (!cursor || busy) return;
    setBusy(true);
    try {
      const page = await load(cursor);
      setOlder([...rows, ...page.rows]);
      setEnd(!page.more);
      setError("");
    } catch (error) {
      setError(explain(error));
    } finally {
      setBusy(false);
    }
  }
  return {
    rows,
    button:
      more && !end ? (
        <Button title={t.older} disabled={busy} onPress={() => void next()} />
      ) : null,
    error,
  };
}
interface ChatProps {
  client: OfficeClient;
  live: Live;
  selected: Selected;
  back: () => void;
  start: () => void;
  drafts: Map<string, Draft>;
}

function Chat({ client, live, selected, back, start, drafts }: ChatProps) {
  const { agent, thread } = selected;
  const [draft, setDraft] = useState<Draft>(
    () =>
      drafts.get(thread) ?? {
        text: "",
        id: randomUUID(),
        locationId: selected.location.id,
      },
  );
  const [failure, setFailure] = useState("");
  const [sending, setSending] = useState(false);
  const load = useCallback(
    () => client.chat(agent.id, thread),
    [client, agent.id, thread],
  );
  const { data, error } = useLive(load, live, "chat:" + agent.id);
  const history = useEarlier(
    data?.turns.slice().reverse() ?? [],
    !!data?.more,
    async (before) => {
      const page = await client.chat(agent.id, thread, false, before);
      return { rows: page.turns.reverse(), more: page.more };
    },
  );
  const last = data?.turns.at(-1);
  const active = last?.status === "running";
  const location = data?.location ?? selected.location;
  const hasDraft = !!(draft.text || draft.file);
  const moved = hasDraft && draft.locationId !== location.id;
  function change(
    text: string,
    file?: Draft["file"],
    locationId = hasDraft ? draft.locationId : location.id,
  ) {
    const value = { text, id: randomUUID(), file, locationId };
    drafts.set(thread, value);
    setDraft(value);
  }
  async function attach() {
    try {
      const result = await getDocumentAsync({ copyToCacheDirectory: true });
      if (!result.canceled) {
        const asset = result.assets[0];
        if (!asset) return;
        const file = new File(asset.uri);
        if (file.size > maxUploadBytes) {
          setFailure(t.fileSize);
          return;
        }
        change(draft.text, { name: asset.name, data: await file.base64() });
        setFailure("");
      }
    } catch (e) {
      setFailure(explain(e));
    }
  }
  async function send() {
    if (sending || !data || live.status !== "online" || (!active && moved))
      return;
    setSending(true);
    setFailure("");
    try {
      if (active) await client.stop(agent.id, thread, last.id);
      else {
        await client.send({ ...draft, agentId: agent.id, thread });
        drafts.delete(thread);
        setDraft({ text: "", id: randomUUID(), locationId: location.id });
      }
    } catch (e) {
      setFailure(explain(e));
    } finally {
      live.refresh();
      setSending(false);
    }
  }
  return (
    <View style={s.flex}>
      <Header
        back={back}
        title={agent.name}
        avatar={agent.avatar}
        subtitle={
          location.kind === "project" ? (location.name ?? "") : t[location.kind]
        }
      >
        <Button title={t.fresh} icon="edit" compact onPress={start} />
      </Header>
      {!data && !error && <ActivityIndicator color={c.mint} />}
      <FlatList
        inverted
        data={history.rows}
        ListFooterComponent={history.button ?? undefined}
        ListEmptyComponent={
          data ? (
            <View style={[s.center, { gap: 10, paddingVertical: 30 }]}>
              <Avatar index={agent.avatar} name={agent.name} size={74} />
              <Text style={s.h2}>{agent.name}</Text>
              {!!agent.jobTitle && <Text style={s.sub}>{agent.jobTitle}</Text>}
            </View>
          ) : undefined
        }
        keyExtractor={(turn) => turn.id}
        contentContainerStyle={s.body}
        renderItem={({ item }) => (
          <View style={{ gap: 14 }}>
            {!!(item.text || item.files.length) && (
              <View
                style={[
                  s.panel,
                  {
                    alignSelf: "flex-end",
                    maxWidth: "90%",
                    borderBottomRightRadius: 4,
                    backgroundColor: c.peach + "1c",
                  },
                ]}
              >
                {item.files.map((file) => (
                  <Text key={file.name} style={s.sub}>
                    {file.name}
                  </Text>
                ))}
                {!!item.text && (
                  <Text selectable style={s.text}>
                    {item.text}
                  </Text>
                )}
              </View>
            )}
            <View style={{ gap: 5 }}>
              <View style={s.row}>
                <Avatar name={agent.name} index={agent.avatar} size={28} />
                <Text style={s.name}>{agent.name}</Text>
              </View>
              {!!item.reply && (
                <Text selectable style={s.text}>
                  {item.reply}
                </Text>
              )}
              {item.status === "running" && (
                <Text style={s.sub}>{t.typing}</Text>
              )}
              {!["complete", "running"].includes(item.status) && (
                <Text style={s.sub}>
                  {t.failedReply} · {item.status}
                </Text>
              )}
            </View>
          </View>
        )}
      />
      {!!history.error && <Text style={s.err}>{history.error}</Text>}
      {!!(failure || error) && <Text style={s.err}>{failure || error}</Text>}
      {moved && (
        <View style={s.panel}>
          <Text style={s.text}>{t.moved}</Text>
          <Button
            title={t.useLocation}
            onPress={() => {
              change(draft.text, draft.file, location.id);
              setFailure("");
            }}
          />
        </View>
      )}
      {draft.file && (
        <Button
          title={draft.file.name}
          icon="x"
          onPress={() => change(draft.text)}
        />
      )}
      <View
        style={[
          s.row,
          {
            gap: 0,
            padding: 4,
            marginHorizontal: 12,
            marginVertical: 10,
            backgroundColor: c.panel,
            borderWidth: 1,
            borderColor: c.line,
            borderRadius: 22,
          },
        ]}
      >
        <Button
          title={t.attach}
          icon="paperclip"
          compact
          disabled={sending}
          onPress={() => void attach()}
        />
        <Field
          style={[
            s.flex,
            {
              maxHeight: 156,
              paddingHorizontal: 6,
              textAlignVertical: "center",
            },
          ]}
          multiline
          placeholder={t.reply}
          value={draft.text}
          editable={!sending}
          maxLength={20000}
          onChangeText={(value) => change(value, draft.file)}
        />
        <Button
          primary
          compact
          icon={active ? "square" : "arrow-up"}
          title={active ? t.stop : t.send}
          disabled={
            sending ||
            live.status !== "online" ||
            !data ||
            (!active && (moved || (!draft.text.trim() && !draft.file)))
          }
          onPress={() => void send()}
        />
      </View>
    </View>
  );
}

export function Chats({ client, live, summary, drafts }: Props) {
  const [selected, select] = useState<Selected>();
  const [error, setError] = useState("");
  const history = useEarlier(summary.threads, summary.more, async (before) => {
    const page = await client.summary(before);
    return { rows: page.threads, more: page.more };
  });
  const [opening, setOpening] = useState(false);
  async function open(agent: Agent, thread?: string, fresh = false) {
    if (opening) return;
    setOpening(true);
    setError("");
    try {
      const view = await client.chat(agent.id, thread, fresh);
      select({ agent, thread: view.thread, location: view.location });
    } catch (e) {
      setError(explain(e));
    } finally {
      setOpening(false);
    }
  }
  if (selected)
    return (
      <Chat
        key={selected.thread}
        selected={selected}
        back={() => select(undefined)}
        start={() => void open(selected.agent, undefined, true)}
        client={client}
        live={live}
        drafts={drafts}
      />
    );
  return (
    <ScrollView contentContainerStyle={s.body}>
      <Text style={s.title}>{t.chats}</Text>
      <ScrollView
        horizontal
        accessibilityLabel={t.team}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 6, paddingHorizontal: 14 }}
        style={{ marginHorizontal: -20 }}
      >
        {summary.agents.map((agent) => (
          <Pressable
            accessibilityRole="button"
            key={agent.id}
            style={({ pressed }) => [
              {
                alignItems: "center",
                width: 84,
                gap: 5,
                opacity: pressed ? 0.65 : 1,
              },
            ]}
            onPress={() => void open(agent)}
          >
            <Avatar name={agent.name} index={agent.avatar} size={64} />
            <Text
              numberOfLines={1}
              style={[s.name, { fontSize: 14, maxWidth: "100%" }]}
            >
              {agent.name}
            </Text>
            {!!agent.jobTitle && (
              <Text
                numberOfLines={1}
                style={[
                  s.sub,
                  { fontSize: 12, maxWidth: "100%", marginTop: -4 },
                ]}
              >
                {agent.jobTitle}
              </Text>
            )}
          </Pressable>
        ))}
      </ScrollView>
      {opening && <ActivityIndicator color={c.mint} />}
      {!!error && <Text style={s.err}>{error}</Text>}
      <Text style={[s.label, { marginBottom: -8 }]}>{t.recent}</Text>
      {!summary.threads.length && <Text style={s.sub}>{t.empty}</Text>}
      <View>
        {history.rows.map((row) => {
          const agent = summary.agents.find((a) => a.id === row.agentId);
          return (
            agent && (
              <Pressable
                accessibilityRole="button"
                key={row.id}
                style={({ pressed }) => [
                  s.card,
                  s.row,
                  { gap: 12, opacity: pressed ? 0.65 : 1 },
                ]}
                onPress={() => void open(agent, row.id)}
              >
                <Avatar name={agent.name} index={agent.avatar} />
                <View style={[s.flex, { gap: 3 }]}>
                  <View style={s.row}>
                    <Text numberOfLines={1} style={[s.name, s.flex]}>
                      {row.title || agent.name}
                    </Text>
                    {!!row.title && (
                      <Text
                        numberOfLines={1}
                        style={[s.sub, { maxWidth: "35%", fontSize: 13 }]}
                      >
                        {agent.name}
                      </Text>
                    )}
                  </View>
                  <Text style={s.sub} numberOfLines={2}>
                    {row.preview || t.typing}
                  </Text>
                </View>
              </Pressable>
            )
          );
        })}
        {history.button}
        {!!history.error && <Text style={s.err}>{history.error}</Text>}
      </View>
    </ScrollView>
  );
}
