import { useState } from "react";
import {
  FlatList,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import type { OfficeClient } from "@office-bot/client";
import type { Summary } from "@office-bot/shared";
import type { Live } from "../data";
import type { ChatTarget } from "../offices/routes";
import { t } from "../strings";
import { Avatar } from "../ui/Avatar";
import { Button, Field } from "../ui/Controls";
import { colors, shared } from "../ui/theme";
import { ChatSearch } from "./ChatSearch";
import type { Draft } from "./Composer";
import { HistoryFooter } from "./HistoryFooter";
import { useHistory } from "./useHistory";

type Agent = Summary["agents"][number];

interface TeamProps {
  agents: Agent[];
  onSelect: (agent: Agent) => void;
}

function Team({ agents, onSelect }: TeamProps) {
  return (
    <ScrollView accessibilityLabel={t.team}>
      {agents.map((agent) => (
        <Pressable
          key={agent.id}
          accessibilityRole="button"
          style={({ pressed }) => [styles.thread, pressed && shared.pressed]}
          onPress={() => onSelect(agent)}
        >
          <Avatar name={agent.name} index={agent.avatar} />
          <View style={shared.flex}>
            <Text numberOfLines={1} style={shared.name}>
              {agent.name}
            </Text>
            {!!agent.jobTitle && (
              <Text style={shared.caption}>{agent.jobTitle}</Text>
            )}
          </View>
        </Pressable>
      ))}
    </ScrollView>
  );
}

interface ThreadRowProps {
  agent: Agent;
  thread: Summary["threads"][number];
  draft?: Draft;
  onPress: () => void;
}

function ThreadRow({ agent, thread, draft, onPress }: ThreadRowProps) {
  const { status, preview, at } = thread;
  const unsent = draft?.text.trim() || draft?.file?.name;
  let caption = preview || (status === "complete" ? t.finished : "");
  let accent;
  if (unsent) {
    caption = t.draft + " · " + unsent;
    accent = styles.draft;
  } else if (status === "running") {
    caption = t.typing;
    accent = styles.state;
  } else if (status && status !== "complete") {
    caption = t.stopped;
  }
  const time = at && new Date(at);

  return (
    <Pressable
      accessibilityRole="button"
      style={({ pressed }) => [styles.thread, pressed && shared.pressed]}
      onPress={onPress}
    >
      <Avatar name={agent.name} index={agent.avatar} />
      <View style={styles.preview}>
        <View style={shared.row}>
          <Text numberOfLines={1} style={[shared.name, shared.flex]}>
            {agent.name}
          </Text>
          {!!time && (
            <Text style={shared.caption}>
              {time.toDateString() === new Date().toDateString()
                ? time.toLocaleTimeString(undefined, {
                    hour: "2-digit",
                    minute: "2-digit",
                  })
                : time.toLocaleDateString()}
            </Text>
          )}
        </View>
        {!!thread.title && (
          <Text numberOfLines={1} style={shared.text}>
            {thread.title}
          </Text>
        )}
        <Text style={[shared.caption, accent]} numberOfLines={2}>
          {caption}
        </Text>
      </View>
    </Pressable>
  );
}

interface ChatsProps {
  client: OfficeClient;
  live: Live;
  summary: Summary;
  drafts: Map<string, Draft>;
  onOpen: (target: ChatTarget) => void;
}

export function Chats({ client, live, summary, drafts, onOpen }: ChatsProps) {
  const [choosing, setChoosing] = useState(false);
  const [search, setSearch] = useState<string>();
  const query = search?.trim();
  const { rows, ...history } = useHistory(
    summary.threads,
    summary.more,
    async (before) => {
      const page = await client.summary(before);

      return { rows: page.threads, more: page.more };
    },
  );
  const agents = new Map(summary.agents.map((agent) => [agent.id, agent]));

  // Unsent first messages have no entry in host history yet.
  const listed = new Set(rows.map(({ id }) => id));
  const pending = Array.from(drafts).flatMap(([id, draft]) =>
    !listed.has(id) && (draft.text || draft.file)
      ? [{ id, agentId: draft.agentId, title: t.fresh, preview: "" }]
      : [],
  );
  const threads = [...pending, ...rows];

  function start(agent: Agent) {
    setChoosing(false);
    onOpen({ agent, fresh: true });
  }

  return (
    <View style={styles.list}>
      <View style={styles.header}>
        {search === undefined ? (
          <>
            <Text style={[shared.heading, shared.flex]}>{t.chats}</Text>
            <Button
              compact
              title={t.findChat}
              icon="search"
              onPress={() => setSearch("")}
            />
            <Button
              compact
              primary
              title={t.fresh}
              icon="edit"
              onPress={() => setChoosing(true)}
            />
          </>
        ) : (
          <>
            <Field
              style={shared.flex}
              autoFocus
              value={search}
              maxLength={200}
              placeholder={t.findChat}
              returnKeyType="search"
              onChangeText={setSearch}
            />
            <Button
              compact
              title={t.cancel}
              icon="x"
              onPress={() => setSearch(undefined)}
            />
          </>
        )}
      </View>
      {query ? (
        <ChatSearch
          key={query}
          query={query}
          client={client}
          live={live}
          agents={summary.agents}
          onOpen={onOpen}
        />
      ) : (
        <FlatList
          data={threads}
          ListEmptyComponent={
            <>
              <Text style={shared.caption}>{t.empty}</Text>
              <Team agents={summary.agents} onSelect={start} />
            </>
          }
          keyboardShouldPersistTaps="handled"
          ListFooterComponent={<HistoryFooter {...history} />}
          renderItem={({ item }) => {
            const agent = agents.get(item.agentId);

            return agent ? (
              <ThreadRow
                agent={agent}
                thread={item}
                draft={drafts.get(item.id)}
                onPress={() => onOpen({ agent, thread: item.id })}
              />
            ) : null;
          }}
        />
      )}
      <Modal
        visible={choosing}
        transparent
        animationType="slide"
        onRequestClose={() => setChoosing(false)}
      >
        <View style={styles.overlay}>
          <Pressable
            style={shared.flex}
            accessibilityLabel={t.cancel}
            onPress={() => setChoosing(false)}
          />
          <View style={styles.sheet}>
            <View style={shared.row}>
              <Text style={[shared.heading, shared.flex]}>{t.fresh}</Text>
              <Button
                compact
                icon="x"
                title={t.cancel}
                onPress={() => setChoosing(false)}
              />
            </View>
            <Team agents={summary.agents} onSelect={start} />
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  list: { flex: 1, paddingHorizontal: 16 },
  header: { ...shared.row, paddingVertical: 8 },
  overlay: { flex: 1, backgroundColor: "#0008" },
  sheet: {
    ...shared.panel,
    maxHeight: "78%",
    paddingBottom: 36,
    borderBottomLeftRadius: 0,
    borderBottomRightRadius: 0,
  },
  thread: { ...shared.card, ...shared.row, gap: 12 },
  preview: { flex: 1, gap: 2 },
  draft: { color: colors.peach },
  state: { color: colors.mint },
});
