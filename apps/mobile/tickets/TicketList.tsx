import { hasAgent } from "../../../src/shared/work/tickets";
import { confirm } from "../ui/confirm";
import Feather from "@expo/vector-icons/Feather";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import type { Board, Summary, Ticket } from "@office-bot/shared";
import { t } from "../strings";
import { Button, Field } from "../ui/Controls";
import { colors, shared } from "../ui/theme";
import { Owner, ticketStatus } from "./TicketFields";

const pageSize = 40;

function badge(ticket: Ticket) {
  if (ticket.question) {
    return { icon: "help-circle", color: colors.peach } as const;
  }
  if (ticket.status === "done") {
    return { icon: "check-circle", color: colors.mint } as const;
  }

  return {
    icon: "circle",
    color: ticket.status === "backlog" ? colors.muted : colors.lilac,
  } as const;
}

interface TicketRowProps {
  ticket: Ticket;
  agents: Summary["agents"];
  label: string;
  onOpen: () => void;
}

function TicketRow({ ticket, agents, label, onOpen }: TicketRowProps) {
  const { icon, color } = badge(ticket);

  return (
    <Pressable
      accessibilityRole="button"
      onPress={onOpen}
      style={({ pressed }) => [
        ticket.question ? styles.attention : styles.row,
        pressed && shared.pressed,
      ]}
    >
      <View style={shared.row}>
        <Text style={styles.number}>TASK-{ticket.id}</Text>
        <View style={shared.flex} />
        <Feather size={15} name={icon} color={color} />
        <Text numberOfLines={1} style={[styles.status, { color }]}>
          {ticket.question ? t.respond : label}
        </Text>
      </View>
      <Text numberOfLines={3} style={shared.name}>
        {ticket.title}
      </Text>
      {ticket.question ? (
        <Text numberOfLines={2} style={shared.caption}>
          {ticket.question.text}
        </Text>
      ) : (
        <Owner agentId={ticket.agentId} agents={agents} />
      )}
    </Pressable>
  );
}

interface TicketListProps {
  board?: Board;
  agents: Summary["agents"];
  filter: string;
  offset: number;
  onFilter: (filter: string) => void;
  onPage: (offset: number) => void;
  onNew: () => void;
  busy: boolean;
  onQueue: (tickets: Ticket[]) => void;
  onOpen: (id: number) => void;
}

export function TicketList({
  board,
  agents,
  filter,
  offset,
  onFilter,
  onPage,
  onNew,
  onQueue,
  busy,
  onOpen,
}: TicketListProps) {
  const query = filter.trim().toLowerCase();
  const tickets =
    board?.tickets.filter((item) =>
      (item.title + " TASK-" + item.id).toLowerCase().includes(query),
    ) ?? [];
  const backlog = tickets.filter(
    (item) => item.status === "backlog" && hasAgent(item.agentId),
  );
  const firstRegular = tickets.find((item) => !item.question);

  return (
    <ScrollView
      contentContainerStyle={shared.body}
      keyboardShouldPersistTaps="handled"
    >
      <View style={shared.row}>
        <Text style={[shared.title, shared.flex]}>{t.tickets}</Text>
        <Button
          compact
          primary
          icon="plus"
          title={t.newTicket}
          onPress={onNew}
        />
      </View>
      <View style={styles.search}>
        <Feather name="search" size={18} color={colors.muted} />
        <Field
          style={styles.input}
          placeholder={t.search}
          value={filter}
          onChangeText={onFilter}
          returnKeyType="search"
        />
      </View>
      {backlog.length > 1 && (
        <Button
          title={t.start + " · " + backlog.length}
          disabled={busy}
          onPress={() =>
            confirm(
              t.startWork,
              backlog
                .map((item) => "TASK-" + item.id + " · " + item.title)
                .join("\n"),
              () => onQueue(backlog),
            )
          }
        />
      )}
      <View>
        {!!tickets[0]?.question && <Text style={styles.needs}>{t.needs}</Text>}
        {tickets.map((ticket) => (
          <View key={ticket.id}>
            {ticket === firstRegular && (
              <Text style={shared.label}>{t.all}</Text>
            )}
            <TicketRow
              ticket={ticket}
              agents={agents}
              label={ticketStatus(ticket, board)}
              onOpen={() => onOpen(ticket.id)}
            />
          </View>
        ))}
      </View>
      {!tickets.length && board && (
        <Text style={shared.caption}>{filter ? t.noResult : t.none}</Text>
      )}
      <View style={shared.row}>
        {offset > 0 && (
          <Button
            title={t.previous}
            onPress={() => onPage(offset - pageSize)}
          />
        )}
        {board?.tickets.length === pageSize && (
          <Button title={t.next} onPress={() => onPage(offset + pageSize)} />
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  search: {
    ...shared.row,
    backgroundColor: colors.panel,
    paddingHorizontal: 14,
    borderRadius: 16,
  },
  input: { flex: 1, paddingHorizontal: 0 },
  needs: { ...shared.label, color: colors.peach },
  row: { ...shared.card, gap: 8 },
  attention: {
    ...shared.panel,
    gap: 8,
    marginTop: 12,
    backgroundColor: colors.peach + "10",
    borderWidth: 1,
    borderColor: colors.peach + "32",
  },
  number: { ...shared.caption, fontSize: 13 },
  status: { ...shared.caption, flexShrink: 1 },
});
