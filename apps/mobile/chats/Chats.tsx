import Feather from "@expo/vector-icons/Feather";
import { Sheet, Option, Search } from "../ui/Sheet";
import { useSyncExternalStore, useState } from "react";
import {
  FlatList,
  ActivityIndicator,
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
import { Button } from "../ui/Controls";
import { colors, shared } from "../ui/theme";
import { ChatSearch } from "./ChatSearch";
import { Composer } from "./Composer";
import { ChatThread } from "./ChatThread";
import type { Drafts, ChatDraft as Draft } from "../drafts";
import { MarkdownPreview } from "../ui/Markdown";
import { Header } from "../ui/Controls";
import { HistoryFooter } from "./HistoryFooter";
import { useHistory } from "./useHistory";

type Agent = Summary["agents"][number];

interface TeamProps {
  agents: Agent[];
  onSelect: (agent: Agent) => void;
}

function Team({ agents, onSelect }: TeamProps) {
  return agents.map((agent) => (
    <Option
      title={agent.name}
      hint={agent.jobTitle}
      key={agent.id}
      leading={<Avatar index={agent.avatar} name={agent.name} size={40} />}
      onPress={() => onSelect(agent)}
    />
  ));
}

interface RosterProps extends TeamProps {
  selected?: string;
  onChoose: () => void;
  onFilter: (id?: string) => void;
}

function Roster({
  agents,
  onSelect,
  selected,
  onChoose,
  onFilter,
}: RosterProps) {
  return (
    <View style={styles.strip}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.people}
        accessibilityLabel={t.team}
      >
        <Pressable
          onPress={onChoose}
          accessibilityLabel={t.fresh}
          accessibilityRole="button"
          style={({ pressed }) => [styles.person, pressed && shared.pressed]}
        >
          <View style={styles.new}>
            <Feather name="plus" color={colors.peach} size={24} />
          </View>
          <Text style={styles.newLabel} numberOfLines={1} adjustsFontSizeToFit>
            {t.fresh}
          </Text>
        </Pressable>
        {agents.map((agent) => {
          const active = selected === agent.id;

          return (
            <Pressable
              key={agent.id}
              accessibilityRole="button"
              accessibilityLabel={agent.name}
              accessibilityState={{ selected: active }}
              accessibilityHint={t.filterAgent}
              onLongPress={() => onSelect(agent)}
              onPress={() => onFilter(active ? undefined : agent.id)}
              style={({ pressed }) => [
                styles.person,
                pressed && shared.pressed,
              ]}
            >
              <View style={[styles.ring, active && styles.activeRing]}>
                <Avatar name={agent.name} index={agent.avatar} size={48} />
              </View>
              <Text
                numberOfLines={1}
                style={[styles.personLabel, active && styles.newLabel]}
              >
                {agent.name}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

interface ThreadRowProps {
  agent?: Agent;
  thread: Summary["threads"][number];
  draft?: Draft;
  onPress: () => void;
}

function ThreadRow({ agent, thread, draft, onPress }: ThreadRowProps) {
  const { status, preview, at } = thread;
  const unsent =
    draft?.text.trim() ||
    draft?.files?.[0]?.name ||
    (draft?.ticketIds?.length ? "TASK-" + draft.ticketIds[0] : "");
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
  if (status === "running" && !unsent) {
    caption = "";
  }
  const time = at && new Date(at);

  return (
    <Pressable
      accessibilityRole="button"
      style={({ pressed }) => [styles.thread, pressed && shared.pressed]}
      onPress={onPress}
    >
      {agent && <Avatar name={agent.name} index={agent.avatar} size={43} />}
      <View style={styles.preview}>
        <View style={shared.row}>
          <Text numberOfLines={1} style={[shared.name, shared.flex]}>
            {thread.title || agent?.name || t.draft}
          </Text>
          {!!time && (
            <Text style={styles.time}>
              {time.toDateString() === new Date().toDateString()
                ? time.toLocaleTimeString(undefined, {
                    hour: "2-digit",
                    minute: "2-digit",
                  })
                : time.toLocaleDateString(undefined, {
                    month: "short",
                    day: "numeric",
                  })}
            </Text>
          )}
        </View>
        {!!agent && (
          <View style={styles.byline}>
            {status === "running" && (
              <ActivityIndicator color={colors.mint} size="small" />
            )}
            <Text
              style={[styles.author, status === "running" && styles.state]}
              numberOfLines={1}
            >
              {agent.name}
              {status === "running" ? " · " + t.typing : ""}
            </Text>
          </View>
        )}
        {caption === preview && preview ? (
          <MarkdownPreview text={preview} />
        ) : (
          !!caption && (
            <Text style={[shared.caption, accent]} numberOfLines={1}>
              {caption}
            </Text>
          )
        )}
      </View>
    </Pressable>
  );
}

interface ChatsProps {
  client: OfficeClient;
  live: Live;
  summary?: Summary;
  drafts: Drafts;
  officeReady: boolean;
  onTools: (
    proposal?: import("../../../src/shared/chat/desktop").DesktopAction,
  ) => void;
  onTicket: (id: number) => void;
  onOpen: (target: ChatTarget) => void;
}

export function Chats({
  client,
  live,
  summary,
  drafts,
  onOpen,
  onTicket,
  officeReady,
  onTools,
}: ChatsProps) {
  const [selected, select] = useState<string>();
  const [choosing, setChoosing] = useState(false);
  const [search, setSearch] = useState<string>();
  const local = useSyncExternalStore(drafts.subscribe, drafts.readChats);
  const [editing, edit] = useState<string>();
  const query = search?.trim();
  const { rows, ...history } = useHistory(
    summary?.threads ?? [],
    summary?.more ?? false,
    async (before) => {
      const page = await client.summary(before);

      return { rows: page.threads, more: page.more };
    },
  );
  const agents = new Map(summary?.agents.map((agent) => [agent.id, agent]));

  // Unsent first messages have no entry in host history yet.
  const listed = new Set(rows.map(({ id }) => id));
  const pending = [...local.keys()]
    .filter((id) => !listed.has(id))
    .map((id) => ({
      id,
      agentId: drafts.chats.get(id)?.agentId ?? "",
      title: t.draft,
      preview: "",
    }));
  const draft = editing && local.get(editing);
  if (editing && draft) {
    const address = drafts.chats.get(editing);
    const agent = address && agents.get(address.agentId);

    return summary && agent && address ? (
      <ChatThread
        client={client}
        drafts={drafts}
        live={live}
        selected={{ ...address, agent }}
        onStart={() => {
          edit(undefined);
          start(agent);
        }}
        onBack={() => edit(undefined)}
        officeReady={officeReady}
        onTools={onTools}
        agents={summary?.agents ?? []}
        onTicket={onTicket}
      />
    ) : (
      <LocalChat
        thread={editing}
        locationId={draft.locationId}
        drafts={drafts}
        client={client}
        live={live}
        back={() => edit(undefined)}
        unavailable={!!summary}
      />
    );
  }
  const active = selected ? agents.get(selected) : undefined;
  const threads = [...pending, ...rows].filter(
    (row) => !active || row.agentId === active.id,
  );

  function start(agent: Agent) {
    setChoosing(false);
    onOpen({ agent, fresh: true });
  }

  function newChat() {
    const only = summary?.agents.length === 1 ? summary.agents[0] : undefined;
    const target = active ?? only;
    if (target) {
      start(target);
    } else {
      setChoosing(true);
    }
  }

  return (
    <View style={styles.list}>
      {summary && search === undefined && (
        <Roster
          agents={summary.agents}
          onChoose={newChat}
          selected={active?.id}
          onSelect={start}
          onFilter={select}
        />
      )}
      <View style={styles.header}>
        {search === undefined ? (
          <>
            <Text style={[shared.heading, shared.flex]} numberOfLines={1}>
              {active?.name ?? t.recent}
            </Text>
            {active && (
              <Button
                title={t.fresh}
                compact
                primary
                icon="edit"
                onPress={() => start(active)}
              />
            )}
            <Button
              compact
              disabled={!summary}
              title={t.findChat}
              icon="search"
              onPress={() => {
                select(undefined);
                setSearch("");
              }}
            />
            <Button
              compact
              disabled={!summary}
              title={t.tools}
              icon="settings"
              onPress={() => onTools()}
            />
          </>
        ) : (
          <>
            <View style={shared.flex}>
              <Search
                autoFocus
                value={search}
                maxLength={200}
                placeholder={t.findChat}
                onChangeText={setSearch}
              />
            </View>
            <Button
              compact
              title={t.cancel}
              icon="x"
              onPress={() => setSearch(undefined)}
            />
          </>
        )}
      </View>
      {query && summary ? (
        <ChatSearch
          key={query}
          query={query}
          client={client}
          live={live}
          agents={summary?.agents ?? []}
          onOpen={onOpen}
        />
      ) : (
        <FlatList
          data={threads}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.history}
          keyboardDismissMode="on-drag"
          ListEmptyComponent={
            summary && (
              <View style={styles.empty}>
                <Avatar
                  index={active?.avatar ?? summary.agents[0]?.avatar}
                  name={active?.name ?? summary.agents[0]?.name ?? t.team}
                  size={86}
                />
                <Text style={[shared.caption, shared.centeredText]}>
                  {active ? t.noChats : t.empty}
                </Text>
                <Button title={t.fresh} icon="edit" primary onPress={newChat} />
              </View>
            )
          }
          keyboardShouldPersistTaps="handled"
          ListFooterComponent={<HistoryFooter {...history} />}
          renderItem={({ item }) => {
            const agent = agents.get(item.agentId);

            return (
              <ThreadRow
                agent={agent}
                thread={item}
                draft={local.get(item.id)}
                onPress={() =>
                  agent ? onOpen({ agent, thread: item.id }) : edit(item.id)
                }
              />
            );
          }}
        />
      )}
      {choosing && (
        <Sheet title={t.fresh} onClose={() => setChoosing(false)}>
          <Team agents={summary?.agents ?? []} onSelect={start} />
        </Sheet>
      )}
    </View>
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
  list: shared.flex,
  strip: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
  },
  people: { paddingHorizontal: 11, paddingTop: 10, paddingBottom: 15, gap: 3 },
  person: { alignItems: "center", width: 68, gap: 5 },
  ring: {
    ...shared.center,
    borderRadius: 28,
    borderWidth: 2,
    borderColor: "transparent",
    padding: 2,
  },
  activeRing: { borderColor: colors.peach },
  new: {
    ...shared.center,
    width: 52,
    height: 52,
    marginVertical: 2,
    borderRadius: 28,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: colors.peach + "88",
    backgroundColor: colors.peach + "0c",
  },
  personLabel: { fontSize: 13, color: colors.ink, fontWeight: "500" },
  newLabel: { fontSize: 13, color: colors.peach, fontWeight: "600" },
  header: {
    ...shared.row,
    paddingVertical: 6,
    paddingLeft: 18,
    paddingRight: 8,
    gap: 1,
  },
  empty: {
    ...shared.center,
    gap: 19,
    paddingVertical: 42,
    paddingHorizontal: 22,
  },
  history: { paddingHorizontal: 18, paddingBottom: 12 },
  thread: {
    ...shared.card,
    ...shared.row,
    gap: 13,
    alignItems: "flex-start",
    paddingVertical: 14,
  },
  preview: { flex: 1, gap: 3 },
  byline: { ...shared.row, gap: 5 },
  author: { color: colors.muted, fontSize: 13, fontWeight: "500" },
  time: { color: colors.dim, fontSize: 12, fontVariant: ["tabular-nums"] },
  draft: { color: colors.peach },
  state: { color: colors.mint },
});
