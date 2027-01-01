import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, FlatList, Pressable, Text } from "react-native";
import type { OfficeClient } from "@office-bot/client";
import type { Summary } from "@office-bot/shared";
import { useLive, type Live } from "../data";
import type { ChatTarget } from "../offices/routes";
import { t } from "../strings";
import { colors, shared } from "../ui/theme";
import { HistoryFooter } from "./HistoryFooter";
import { useHistory } from "./useHistory";

interface SearchProps {
  query: string;
  client: OfficeClient;
  live: Live;
  agents: Summary["agents"];
  onOpen: (target: ChatTarget) => void;
}

export function ChatSearch(props: SearchProps) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setReady(true), 250);

    return () => clearTimeout(timer);
  }, []);

  return ready ? (
    <Results {...props} />
  ) : (
    <ActivityIndicator color={colors.mint} />
  );
}

function Results({ query, client, live, agents, onOpen }: SearchProps) {
  const load = useCallback(() => client.searchChats(query), [client, query]);
  const { data, error } = useLive(load, live, "history");
  const { rows, ...history } = useHistory(
    data?.matches ?? [],
    !!data?.more,
    async (before) => {
      const result = await client.searchChats(query, before);

      return { rows: result.matches, more: result.more };
    },
  );
  if (error) {
    return (
      <Text style={shared.error} onPress={() => live.refresh()}>
        {error} · {t.retry}
      </Text>
    );
  }
  if (!data) {
    return <ActivityIndicator color={colors.mint} />;
  }

  return (
    <FlatList
      data={rows}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      ListEmptyComponent={<Text style={shared.caption}>{t.noChats}</Text>}
      ListFooterComponent={<HistoryFooter {...history} />}
      renderItem={({ item }) => {
        const agent = agents.find((a) => a.id === item.agentId);

        return agent ? (
          <Pressable
            accessibilityRole="button"
            style={shared.card}
            onPress={() =>
              onOpen({ agent, thread: item.thread, focus: item.id })
            }
          >
            <Text style={shared.name} numberOfLines={1}>
              {agent.name} · {item.title}
            </Text>
            <Text style={shared.text}>{item.snippet}</Text>
            <Text style={shared.caption}>
              {item.author === "user" ? t.me : agent.name} ·{" "}
              {new Date(item.at).toLocaleString()}
            </Text>
          </Pressable>
        ) : null;
      }}
    />
  );
}
