import { useSyncExternalStore, useState } from "react";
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
  const time = at && new Date(at);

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
            {agent?.name ?? t.draft}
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
        {caption === preview && preview ? (
          <MarkdownPreview text={preview} />
        ) : (
          <Text style={[shared.caption, accent]} numberOfLines={2}>
            {caption}
          </Text>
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
              disabled={!summary}
              title={t.tools}
              icon="settings"
              onPress={() => onTools()}
            />
            <Button
              compact
              disabled={!summary}
              title={t.findChat}
              icon="search"
              onPress={() => setSearch("")}
            />
            <Button
              compact
              primary
              disabled={!summary}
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
          ListEmptyComponent={
            <>
              <Text style={shared.caption}>{t.empty}</Text>
              <Team agents={summary?.agents ?? []} onSelect={start} />
            </>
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
            <Team agents={summary?.agents ?? []} onSelect={start} />
          </View>
        </View>
      </Modal>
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
