import Feather from "@expo/vector-icons/Feather";
import { useCallback, useState } from "react";
import {
  ActivityIndicator,
  Keyboard,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import type { OfficeClient } from "@office-bot/client";
import { ticketPageSize, type Board, type Summary } from "@office-bot/shared";
import { type Live, useLive } from "../data";
import { t } from "../strings";
import { Button, Field } from "../ui/Controls";
import { colors, shared } from "../ui/theme";
import { Choice, ticketStatus, requestLabel } from "./TicketFields";

interface TicketListProps {
  client: OfficeClient;
  live: Live;
  agents: Summary["agents"];
  onNew: (statuses: Board["statuses"]) => void;
  onOpen: (id: number) => void;
}

export function TicketList({
  client,
  live,
  agents,
  onNew,
  onOpen,
}: TicketListProps) {
  const [offset, setOffset] = useState(0);
  const [filter, setFilter] = useState("");
  const [search, setSearch] = useState(false);
  const [decisions, setDecisions] = useState(false);
  // A new query has its own live store. Late pages cannot publish to it.
  const load = useCallback(
    () => client.tickets(offset, undefined, filter, decisions),
    [client, offset, filter, decisions],
  );
  const { data: board, error } = useLive(load, live, "board");

  function changeFilter(text: string) {
    setFilter(text);
    setOffset(0);
  }

  function changeView(next: boolean) {
    setDecisions(next);
    setOffset(0);
  }

  function toggleSearch() {
    if (search) {
      changeFilter("");
    }
    setSearch(!search);
  }

  return (
    <View style={styles.container}>
      <View style={shared.row}>
        {search ? (
          <Field
            autoFocus
            style={shared.flex}
            placeholder={t.search}
            value={filter}
            maxLength={500}
            onChangeText={changeFilter}
            returnKeyType="search"
          />
        ) : (
          <Text style={[shared.title, shared.flex]}>{t.tickets}</Text>
        )}
        <Button
          compact
          title={search ? t.cancel : t.search}
          icon={search ? "x" : "search"}
          onPress={toggleSearch}
        />
      </View>
      <View style={shared.wrap}>
        <Choice
          title={t.needs}
          selected={decisions}
          onPress={() => changeView(true)}
        />
        <Choice
          title={t.all}
          selected={!decisions}
          onPress={() => changeView(false)}
        />
      </View>
      <ScrollView
        key={JSON.stringify([filter, decisions, offset])}
        style={shared.flex}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
      >
        {!!error && (
          <View style={shared.panel}>
            <Text style={shared.error}>{error}</Text>
            <Button title={t.retry} onPress={() => live.refresh()} />
          </View>
        )}
        {!board && !error && (
          <ActivityIndicator
            accessibilityLabel={t.loading}
            color={colors.mint}
          />
        )}
        {board && !error && !board.tickets.length && (
          <Text style={shared.caption}>{filter ? t.noResult : t.none}</Text>
        )}
        {board?.tickets.map((ticket) => {
          const owner =
            agents.find((item) => item.id === ticket.agentId)?.name ??
            (ticket.agentId === "me" ? t.me : t.unassigned);

          const metadata = [
            `TASK-${ticket.id}`,
            ticketStatus(ticket, board),
            owner,
          ].join(" · ");
          const action = ticket.question && requestLabel(ticket.question);

          return (
            <Pressable
              key={ticket.id}
              accessibilityRole="button"
              accessibilityLabel={[ticket.title, action, metadata]
                .filter(Boolean)
                .join(", ")}
              onPress={() => {
                Keyboard.dismiss();
                onOpen(ticket.id);
              }}
              style={({ pressed }) => [shared.card, pressed && shared.pressed]}
            >
              <View style={shared.row}>
                <Text numberOfLines={2} style={[shared.name, shared.flex]}>
                  {ticket.title}
                </Text>
                <Feather name="chevron-right" color={colors.muted} size={18} />
              </View>
              {action && <Text style={styles.action}>{action}</Text>}
              <Text style={shared.caption}>{metadata}</Text>
            </Pressable>
          );
        })}
        <View style={shared.row}>
          {offset > 0 && (
            <Button
              title={t.previous}
              onPress={() => setOffset(offset - ticketPageSize)}
            />
          )}
          {board?.more && (
            <Button
              title={t.next}
              onPress={() => setOffset(offset + ticketPageSize)}
            />
          )}
        </View>
      </ScrollView>
      <Button
        primary
        title={t.newTicket}
        icon="plus"
        disabled={!board}
        onPress={() => board && onNew(board.statuses)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, paddingHorizontal: 18, paddingVertical: 10, gap: 10 },
  action: { ...shared.caption, color: colors.peach, fontWeight: "600" },
});
