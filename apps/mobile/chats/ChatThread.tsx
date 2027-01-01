import { useCallback } from "react";
import {
  ActivityIndicator,
  FlatList,
  StyleSheet,
  Text,
  View,
} from "react-native";
import type { OfficeClient } from "@office-bot/client";
import type { Conversation, Summary } from "@office-bot/shared";
import { useLive, type Live } from "../data";
import { t } from "../strings";
import { Avatar } from "../ui/Avatar";
import { Button, Header } from "../ui/Controls";
import { Markdown } from "../ui/Markdown";
import { avatarSize, colors, shared } from "../ui/theme";
import { Composer, type Draft } from "./Composer";
import { HistoryFooter } from "./HistoryFooter";
import { useHistory } from "./useHistory";

type Agent = Summary["agents"][number];

export type SelectedChat = Pick<Conversation, "thread" | "location"> & {
  agent: Agent;
};

interface TurnProps {
  agent: Agent;
  turn: Conversation["turns"][number];
}

function Turn({ agent, turn }: TurnProps) {
  return (
    <View style={styles.turn}>
      {!!(turn.text || turn.files.length) && (
        <View style={styles.message}>
          {turn.files.map((file) => (
            <Text key={file.name} style={shared.caption}>
              {file.name}
            </Text>
          ))}
          {!!turn.text && (
            <Text selectable style={shared.text}>
              {turn.text}
            </Text>
          )}
        </View>
      )}
      <View style={styles.reply}>
        <View style={shared.row}>
          <Avatar
            name={agent.name}
            index={agent.avatar}
            size={avatarSize.author}
          />
          <Text style={[shared.name, shared.flex]}>{agent.name}</Text>
        </View>
        {!!turn.reply && <Markdown text={turn.reply} />}
        {turn.status === "running" && (
          <Text style={shared.caption}>{t.typing}</Text>
        )}
        {!["complete", "running"].includes(turn.status) && (
          <Text style={shared.caption}>
            {t.failedReply} · {turn.status}
          </Text>
        )}
      </View>
    </View>
  );
}

function EmptyChat({ agent }: { agent: Agent }) {
  return (
    <View style={styles.empty}>
      <Avatar index={agent.avatar} name={agent.name} size={74} />
      <Text style={shared.heading}>{agent.name}</Text>
      {!!agent.jobTitle && <Text style={shared.caption}>{agent.jobTitle}</Text>}
    </View>
  );
}

interface ChatThreadProps {
  client: OfficeClient;
  live: Live;
  selected: SelectedChat;
  onBack: () => void;
  onStart: () => void;
  drafts: Map<string, Draft>;
}

export function ChatThread({
  client,
  live,
  selected,
  onBack,
  onStart,
  drafts,
}: ChatThreadProps) {
  const { agent, thread } = selected;
  const load = useCallback(
    () => client.chat(agent.id, thread),
    [client, agent.id, thread],
  );
  const { data, error } = useLive(load, live, "chat:" + agent.id);
  const { rows, ...history } = useHistory(
    data?.turns.slice().reverse() ?? [],
    !!data?.more,
    async (before) => {
      const page = await client.chat(agent.id, thread, false, before);

      return { rows: page.turns.reverse(), more: page.more };
    },
  );
  const location = data?.location ?? selected.location;
  const subtitle =
    location.kind === "project" ? location.name : t[location.kind];

  return (
    <View style={shared.flex}>
      <Header
        back={onBack}
        title={agent.name}
        avatar={agent.avatar}
        subtitle={subtitle}
      >
        <Button title={t.fresh} icon="edit" compact onPress={onStart} />
      </Header>
      {!data && !error && <ActivityIndicator color={colors.mint} />}
      <FlatList
        inverted
        data={rows}
        ListFooterComponent={
          history.hasMore || history.error ? (
            <HistoryFooter {...history} />
          ) : undefined
        }
        ListEmptyComponent={data ? <EmptyChat agent={agent} /> : undefined}
        keyExtractor={(turn) => turn.id}
        contentContainerStyle={shared.body}
        renderItem={({ item }) => <Turn turn={item} agent={agent} />}
      />
      {!!error && <Text style={shared.error}>{error}</Text>}
      <Composer
        client={client}
        live={live}
        agentId={agent.id}
        thread={thread}
        locationId={location.id}
        conversation={data}
        drafts={drafts}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  turn: { gap: 14 },
  message: {
    ...shared.panel,
    alignSelf: "flex-end",
    maxWidth: "90%",
    borderBottomRightRadius: 4,
    backgroundColor: colors.peach + "1c",
  },
  reply: { gap: 10 },
  empty: { ...shared.center, gap: 10, paddingVertical: 30 },
});
