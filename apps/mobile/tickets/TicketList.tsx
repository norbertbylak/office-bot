import Feather from "@expo/vector-icons/Feather";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import type { Board, Summary, Ticket } from "@office-bot/shared";
import { t } from "../strings";
import { Button, Field } from "../ui/Controls";
import { MarkdownPreview } from "../ui/Markdown";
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
      <View style={styles.meta}>
        <Text style={shared.caption}>TASK-{ticket.id}</Text>
        <View style={[shared.row, shared.shrink]}>
          <Feather size={16} name={icon} color={color} />
          <Text style={[shared.caption, shared.shrink, { color }]}>
            {ticket.question ? t.respond : label}
          </Text>
        </View>
      </View>
      <Text style={shared.name}>{ticket.title}</Text>
      {ticket.question ? (
        <MarkdownPreview text={ticket.question.text} />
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
  onOpen,
}: TicketListProps) {
  const query = filter.trim().toLowerCase();
  const tickets =
    board?.tickets.filter((item) =>
      (item.title + " TASK-" + item.id).toLowerCase().includes(query),
    ) ?? [];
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
      <View style={shared.wrap}>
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
  meta: {
    ...shared.wrap,
    alignItems: "center",
    justifyContent: "space-between",
  },
});
