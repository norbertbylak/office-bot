import { useCallback, useState } from "react";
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
import { colors, shared } from "../ui/theme";
import { Composer, type Draft } from "./Composer";
import { HistoryFooter } from "./HistoryFooter";
import { useHistory } from "./useHistory";

type Agent = Summary["agents"][number];

export type SelectedChat = Pick<Conversation, "thread" | "location"> & {
  agent: Agent;
  view: Conversation;
  focus?: string;
};

interface MessageProps {
  text: string;
  onTicket: (id: number) => void;
}

function Message({ text, onTicket }: MessageProps) {
  const parts = [];
  let start = 0;
  for (const match of text.matchAll(/\bTASK-\d+\b/gi)) {
    const id = Number(match[0].slice(5));
    if (!Number.isSafeInteger(id) || id < 1) {
      continue;
    }
    parts.push(text.slice(start, match.index));
    parts.push(
      <Text
        key={match.index}
        accessibilityRole="link"
        style={styles.link}
        onPress={() => onTicket(id)}
      >
        {match[0]}
      </Text>,
    );
    start = match.index + match[0].length;
  }
  parts.push(text.slice(start));

  return (
    <Text selectable style={shared.text}>
      {parts}
    </Text>
  );
}

interface TurnProps {
  onTicket: (id: number) => void;
  focused: boolean;
  agent: Agent;
  turn: Conversation["turns"][number];
}

function Turn({ agent, turn, focused, onTicket }: TurnProps) {
  return (
    <View style={[styles.turn, focused && styles.focus]}>
      {!!(turn.text || turn.files.length) && (
        <View style={styles.message}>
          {turn.files.map((file) => (
            <Text key={file.name} style={shared.caption}>
              {file.name}
            </Text>
          ))}
          {!!turn.text && <Message text={turn.text} onTicket={onTicket} />}
        </View>
      )}
      <View style={styles.reply}>
        <View style={shared.row}>
          <Avatar name={agent.name} index={agent.avatar} size={28} />
          <Text style={shared.name}>{agent.name}</Text>
        </View>
        {!!turn.reply && <Message text={turn.reply} onTicket={onTicket} />}
        {(["ticketIds", "created", "updated"] as const).map(
          (kind) =>
            turn[kind].length > 0 && (
              <View key={kind} style={shared.wrap}>
                {turn[kind].map((id) => (
                  <Button
                    key={id}
                    title={
                      kind === "ticketIds"
                        ? "TASK-" + id
                        : t[kind] + " · TASK-" + id
                    }
                    onPress={() => onTicket(id)}
                  />
                ))}
              </View>
            ),
        )}
        {turn.status === "complete" &&
          !turn.reply &&
          !turn.created.length &&
          !turn.updated.length && (
            <Text style={shared.caption}>{t.finished}</Text>
          )}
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
  onTicket: (id: number) => void;
  drafts: Map<string, Draft>;
}

export function ChatThread({
  client,
  live,
  selected,
  onBack,
  onStart,
  onTicket,
  drafts,
}: ChatThreadProps) {
  const { agent, thread } = selected;
  const load = useCallback(
    () => client.chat(agent.id, thread),
    [client, agent.id, thread],
  );
  const { data, error } = useLive(load, live, "chat:" + agent.id);
  const [focus, setFocus] = useState(selected.focus);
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
      <Timeline
        key={focus ?? "latest"}
        selected={selected}
        client={client}
        data={focus ? selected.view : (data ?? selected.view)}
        focus={focus}
        onTicket={onTicket}
      />
      {!!focus && (
        <Button
          title={t.latest}
          icon="arrow-down"
          onPress={() => setFocus(undefined)}
        />
      )}
      {!!error && (
        <Text style={shared.error} onPress={() => live.refresh()}>
          {error} · {t.retry}
        </Text>
      )}
      <Composer
        client={client}
        live={live}
        agentId={agent.id}
        thread={thread}
        locationId={location.id}
        conversation={data}
        onSent={() => setFocus(undefined)}
        drafts={drafts}
      />
    </View>
  );
}

interface TimelineProps extends Pick<
  ChatThreadProps,
  "client" | "selected" | "onTicket"
> {
  data: Conversation;
  focus?: string;
}

function Timeline({ client, selected, data, focus, onTicket }: TimelineProps) {
  const { agent, thread } = selected;
  const { rows, ...history } = useHistory(
    data.turns.slice().reverse(),
    data.more,
    async (before) => {
      const page = await client.chat(agent.id, thread, false, before);

      return { rows: page.turns.reverse(), more: page.more };
    },
  );

  return (
    <FlatList
      inverted={rows.length > 0}
      keyboardDismissMode="on-drag"
      keyboardShouldPersistTaps="handled"
      data={rows}
      ListFooterComponent={
        history.hasMore || history.error ? (
          <HistoryFooter {...history} />
        ) : undefined
      }
      ListEmptyComponent={<EmptyChat agent={agent} />}
      keyExtractor={(turn) => turn.id}
      contentContainerStyle={shared.body}
      renderItem={({ item }) => (
        <Turn
          turn={item}
          agent={agent}
          focused={focus === item.id}
          onTicket={onTicket}
        />
      )}
    />
  );
}

const styles = StyleSheet.create({
  link: { color: colors.peach, textDecorationLine: "underline" },
  focus: { borderLeftWidth: 2, borderLeftColor: colors.mint, paddingLeft: 10 },
  turn: { gap: 14 },
  message: {
    ...shared.panel,
    alignSelf: "flex-end",
    maxWidth: "90%",
    borderBottomRightRadius: 4,
    backgroundColor: colors.peach + "1c",
  },
  reply: { gap: 5 },
  empty: { ...shared.center, gap: 10, paddingVertical: 30 },
});
