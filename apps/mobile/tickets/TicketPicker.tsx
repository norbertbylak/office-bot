import { useCallback, useState } from "react";
import { Text, View } from "react-native";
import { maxChatTickets } from "@office-bot/shared";
import type { OfficeClient } from "@office-bot/client";
import { useLive, type Live } from "../data";
import { t } from "../strings";
import { Button } from "../ui/Controls";
import { Option, Search } from "../ui/Sheet";
import { StageMark } from "./StageMark";
import { shared } from "../ui/theme";

interface Props {
  client: OfficeClient;
  live: Live;
  ids: number[];
  exclude?: number;
  onChange: (ids: number[]) => void;
}

export function TicketPicker({ client, live, ids, exclude, onChange }: Props) {
  const [query, setQuery] = useState("");
  const load = useCallback(
    () => client.tickets(0, undefined, query.trim()),
    [client, query],
  );
  const { data, error, ready } = useLive(load, live, "board");
  const matches = data?.tickets.filter(
    (ticket) => ticket.id !== exclude && !ids.includes(ticket.id),
  );

  return (
    <View style={shared.stack}>
      <View style={shared.wrap}>
        {ids.map((id) => (
          <Button
            key={id}
            title={"TASK-" + id}
            icon="x"
            onPress={() => onChange(ids.filter((value) => value !== id))}
          />
        ))}
      </View>
      <Search
        placeholder={t.search}
        value={query}
        onChangeText={setQuery}
        maxLength={500}
      />
      {!!error && <Text style={shared.error}>{error}</Text>}
      {ready && query.trim() !== "" && !matches?.length && (
        <Text style={shared.caption}>{t.noResult}</Text>
      )}
      {matches?.map((ticket) => (
        <Option
          key={ticket.id}
          disabled={
            !ready || (exclude === undefined && ids.length >= maxChatTickets)
          }
          leading={<StageMark status={ticket.status} />}
          title={"TASK-" + ticket.id + " · " + ticket.title}
          onPress={() => {
            onChange([...ids, ticket.id]);
            setQuery("");
          }}
        />
      ))}
    </View>
  );
}
