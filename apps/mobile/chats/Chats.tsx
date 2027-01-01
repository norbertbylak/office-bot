import type { DesktopAction } from "../../../src/shared/chat/desktop";
import { OfficeTools } from "../management/OfficeTools";
import { Composer } from "./Composer";
import { Button, Header } from "../ui/Controls";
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
import { ChatThread } from "./ChatThread";
import type { ChatAddress, Drafts } from "../drafts";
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
  agent?: Agent;
  thread: Pick<Summary["threads"][number], "title" | "preview">;
  onPress: () => void;
}

function ThreadRow({ agent, thread, onPress }: ThreadRowProps) {
  return (
    <Pressable
      accessibilityRole="button"
      style={({ pressed }) => [styles.thread, pressed && shared.pressed]}
      onPress={onPress}
    >
      {agent && <Avatar name={agent.name} index={agent.avatar} />}
      <View style={styles.preview}>
        <View style={shared.row}>
          <Text numberOfLines={1} style={[shared.name, shared.flex]}>
            {thread.title || agent?.name}
          </Text>
          {!!thread.title && agent && (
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
  summary?: Summary;
  ready: boolean;
  drafts: Drafts;
}

export function Chats({ client, live, summary, ready, drafts }: ChatsProps) {
  const [tools, showTools] = useState<boolean | DesktopAction>(false);
  const [selection, select] =
    useState<Pick<ChatAddress, "thread" | "location">>();
  const agents = new Map(summary?.agents.map((agent) => [agent.id, agent]));
  const agentId = selection && drafts.chats.get(selection.thread)?.agentId;
  const agent = agentId ? agents.get(agentId) : undefined;
  const selected = selection && agent && { ...selection, agent };
  const local = useSyncExternalStore(drafts.subscribe, () =>
    selection ? undefined : drafts.readChats(),
  );
  const [failure, setFailure] = useState<{
    message: string;
    untilRefresh?: Summary;
  }>();
  const [opening, setOpening] = useState(false);
  const { rows, ...history } = useHistory(
    summary?.threads ?? [],
    summary?.more ?? false,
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
      select(address);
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

  if (tools && summary) {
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
  if (selected && summary) {
    return (
      <ChatThread
        key={selected.thread}
        agents={summary.agents}
        selected={selected}
        officeReady={ready}
        onTools={(proposal) => showTools(proposal ?? true)}
        onBack={() => select(undefined)}
        onStart={() => void open(selected.agent, undefined, true)}
        client={client}
        live={live}
        drafts={drafts}
      />
    );
  }

  if (selection) {
    return (
      <LocalChat
        key={selection.thread}
        thread={selection.thread}
        locationId={selection.location.id}
        drafts={drafts}
        live={live}
        client={client}
        back={() => select(undefined)}
        unavailable={!!summary}
      />
    );
  }
  const pending = [...(local ?? [])].map(([id, draft]) => {
    const agentId = drafts.chats.get(id)?.agentId;
    const preview =
      draft.text.trim() ||
      draft.files?.[0]?.name ||
      (draft.ticketIds?.length ? "TASK-" + draft.ticketIds[0] : draft.text);

    return { id, agentId, title: t.draft, preview };
  });
  const pinned = new Set(pending.map(({ id }) => id));
  const header = (
    <View style={styles.header}>
      <View style={shared.row}>
        <Text style={[shared.title, shared.flex]}>{t.chats}</Text>
        <Button
          disabled={!summary}
          title={t.tools}
          icon="settings"
          onPress={() => showTools(true)}
        />
      </View>
      {summary && (
        <Team agents={summary.agents} onSelect={(agent) => void open(agent)} />
      )}
      {opening && <ActivityIndicator color={colors.mint} />}
      {failure &&
        (!failure.untilRefresh || failure.untilRefresh === summary) && (
          <Text style={shared.error}>{failure.message}</Text>
        )}
      <Text style={shared.label}>{summary ? t.recent : t.localDrafts}</Text>
    </View>
  );

  return (
    <FlatList
      contentContainerStyle={styles.list}
      data={[...pending, ...rows.filter((row) => !pinned.has(row.id))]}
      keyExtractor={(thread) => thread.id}
      ListHeaderComponent={header}
      ListEmptyComponent={
        <Text style={shared.caption}>{summary ? t.empty : t.noDrafts}</Text>
      }
      ListFooterComponent={<HistoryFooter {...history} />}
      renderItem={({ item }) => {
        const owner = item.agentId ? agents.get(item.agentId) : undefined;
        function openRow() {
          if (owner) {
            void open(owner, item.id);

            return;
          }
          const draft = drafts.readChats().get(item.id);
          if (draft) {
            select({
              thread: item.id,
              location: { kind: "draft", id: draft.locationId },
            });
          }
        }

        return <ThreadRow agent={owner} thread={item} onPress={openRow} />;
      }}
    />
  );
}

interface LocalChatProps extends Pick<
  ChatsProps,
  "drafts" | "client" | "live"
> {
  thread: string;
  locationId: string;
  back: () => void;
  unavailable: boolean;
}

function LocalChat({
  thread,
  locationId,
  back,
  unavailable,
  drafts,
  client,
  live,
}: LocalChatProps) {
  const [extras, showExtras] = useState(false);

  return (
    <View style={shared.flex}>
      <Header title={t.draft} back={back} />
      <View style={[shared.flex, shared.body]}>
        <Text style={shared.caption}>
          {unavailable ? t.chatUnavailable : t.verifyDraft}
        </Text>
      </View>
      <Composer
        thread={thread}
        locationId={locationId}
        drafts={drafts}
        client={client}
        live={live}
        extras={extras}
        showExtras={showExtras}
        agents={[]}
      />
    </View>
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
