import type { DesktopAction } from "../../../src/shared/chat/desktop";
import { OfficeTools } from "../management/OfficeTools";
import { Button } from "../ui/Controls";
import { useState, useSyncExternalStore } from "react";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import type { OfficeClient } from "@office-bot/client";
import { RemoteError, type Summary } from "@office-bot/shared";
import type { Live } from "../data";
import { explain, t } from "../strings";
import { Avatar } from "../ui/Avatar";
import { colors, shared } from "../ui/theme";
import { ChatThread, type SelectedChat } from "./ChatThread";
import type { Drafts } from "../drafts";
import { HistoryFooter } from "./HistoryFooter";
import { useHistory } from "./useHistory";

type Agent = Summary["agents"][number];

interface TeamProps {
  agents: Agent[];
  onSelect: (agent: Agent) => void;
}

function Team({ agents, onSelect }: TeamProps) {
  return (
    <ScrollView
      horizontal
      accessibilityLabel={t.team}
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.team}
      style={styles.strip}
    >
      {agents.map((agent) => (
        <Pressable
          key={agent.id}
          accessibilityRole="button"
          style={({ pressed }) => [styles.agent, pressed && shared.pressed]}
          onPress={() => onSelect(agent)}
        >
          <Avatar name={agent.name} index={agent.avatar} size={64} />
          <Text numberOfLines={1} style={styles.name}>
            {agent.name}
          </Text>
          {!!agent.jobTitle && (
            <Text numberOfLines={1} style={styles.job}>
              {agent.jobTitle}
            </Text>
          )}
        </Pressable>
      ))}
    </ScrollView>
  );
}

interface ThreadRowProps {
  agent: Agent;
  thread: Summary["threads"][number];
  onPress: () => void;
}

function ThreadRow({ agent, thread, onPress }: ThreadRowProps) {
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
            {thread.title || agent.name}
          </Text>
          {!!thread.title && (
            <Text numberOfLines={1} style={styles.author}>
              {agent.name}
            </Text>
          )}
        </View>
        <Text style={shared.caption} numberOfLines={2}>
          {thread.preview || t.typing}
        </Text>
      </View>
    </Pressable>
  );
}

interface ChatsProps {
  client: OfficeClient;
  live: Live;
  summary: Summary;
  drafts: Drafts;
}

export function Chats({ client, live, summary, drafts }: ChatsProps) {
  const [tools, showTools] = useState<boolean | DesktopAction>(false);
  const [selected, select] = useState<SelectedChat>();
  const local = useSyncExternalStore(drafts.subscribe, () =>
    selected ? undefined : drafts.readChats(),
  );
  const [failure, setFailure] = useState<{
    message: string;
    untilRefresh?: Summary;
  }>();
  const [opening, setOpening] = useState(false);
  const { rows, ...history } = useHistory(
    summary.threads,
    summary.more,
    async (before) => {
      const page = await client.summary(before);

      return { rows: page.threads, more: page.more };
    },
  );

  async function open(agent: Agent, thread?: string, fresh = false) {
    if (opening) {
      return;
    }
    setOpening(true);
    setFailure(undefined);
    try {
      const cached =
        !fresh && drafts.localChat(agent.id, thread, live.status !== "online");
      const view = cached || (await client.chat(agent.id, thread, fresh));
      const address = {
        agentId: agent.id,
        thread: view.thread,
        location: view.location,
      };
      drafts.chats.set(agent.id, address);
      drafts.chats.set(view.thread, address);
      select({ agent, thread: view.thread, location: view.location });
    } catch (error) {
      const offline =
        error instanceof RemoteError && error.reason === "offline";
      setFailure({
        message: explain(error),
        untilRefresh: offline ? summary : undefined,
      });
    } finally {
      setOpening(false);
    }
  }

  if (tools) {
    return (
      <OfficeTools
        client={client}
        live={live}
        summary={summary}
        drafts={drafts}
        back={() => showTools(false)}
        proposal={tools === true ? undefined : tools}
        selected={
          selected && { agentId: selected.agent.id, thread: selected.thread }
        }
      />
    );
  }
  if (selected) {
    return (
      <ChatThread
        key={selected.thread}
        agents={summary.agents}
        selected={selected}
        onTools={(proposal) => showTools(proposal ?? true)}
        onBack={() => select(undefined)}
        onStart={() => void open(selected.agent, undefined, true)}
        client={client}
        live={live}
        drafts={drafts}
      />
    );
  }

  const agents = new Map(summary.agents.map((agent) => [agent.id, agent]));
  const restored = new Map(
    summary.draftThreads?.map((row) => [row.id, row.agentId]),
  );
  const pending = [...(local ?? [])].flatMap(([id, draft]) => {
    const agentId = drafts.chats.get(id)?.agentId ?? restored.get(id);
    const agent = agentId && agents.get(agentId);
    if (!agent) {
      return [];
    }
    const preview =
      draft.text.trim() ||
      draft.files?.[0]?.name ||
      (draft.ticketIds?.length ? "TASK-" + draft.ticketIds[0] : draft.text);

    return [{ id, agentId: agent.id, title: t.draft, preview }];
  });
  const pinned = new Set(pending.map(({ id }) => id));
  const header = (
    <View style={styles.header}>
      <View style={shared.row}>
        <Text style={[shared.title, shared.flex]}>{t.chats}</Text>
        <Button
          title={t.tools}
          icon="settings"
          onPress={() => showTools(true)}
        />
      </View>
      <Team agents={summary.agents} onSelect={(agent) => void open(agent)} />
      {opening && <ActivityIndicator color={colors.mint} />}
      {failure &&
        (!failure.untilRefresh || failure.untilRefresh === summary) && (
          <Text style={shared.error}>{failure.message}</Text>
        )}
      <Text style={shared.label}>{t.recent}</Text>
    </View>
  );

  return (
    <FlatList
      contentContainerStyle={styles.list}
      data={[...pending, ...rows.filter((row) => !pinned.has(row.id))]}
      keyExtractor={(thread) => thread.id}
      ListHeaderComponent={header}
      ListEmptyComponent={<Text style={shared.caption}>{t.empty}</Text>}
      ListFooterComponent={<HistoryFooter {...history} />}
      renderItem={({ item }) => {
        const agent = agents.get(item.agentId);

        return agent ? (
          <ThreadRow
            agent={agent}
            thread={item}
            onPress={() => void open(agent, item.id)}
          />
        ) : null;
      }}
    />
  );
}

const styles = StyleSheet.create({
  list: { padding: 20 },
  header: { gap: 16, paddingBottom: 8 },
  team: { gap: 6, paddingHorizontal: 14 },
  strip: { marginHorizontal: -20 },
  agent: { alignItems: "center", width: 84, gap: 5 },
  name: { ...shared.name, fontSize: 14, maxWidth: "100%" },
  job: { ...shared.caption, fontSize: 12, maxWidth: "100%", marginTop: -4 },
  thread: { ...shared.card, ...shared.row, gap: 12 },
  preview: { flex: 1, gap: 3 },
  author: { ...shared.caption, maxWidth: "35%", fontSize: 13 },
});
