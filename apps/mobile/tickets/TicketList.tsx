import type { TicketFilters } from "../../../src/shared/work/ticketSearch";
import { hasAgent } from "../../../src/shared/work/tickets";
import { revisionOf } from "../../../src/shared/work/revision";
import type { Drafts } from "../drafts";
import { confirm } from "../ui/confirm";
import { useSubmission } from "./useSubmission";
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
import { ticketPageSize, type Summary } from "@office-bot/shared";
import { type Live, useLive } from "../data";
import { t } from "../strings";
import { Button, Field } from "../ui/Controls";
import { colors, shared } from "../ui/theme";
import {
  Choice,
  nameFor,
  ownerId,
  ticketStatus,
  requestLabel,
} from "./TicketFields";

interface TicketListProps {
  client: OfficeClient;
  live: Live;
  summary: Summary;
  drafts: Drafts;
  officeReady: boolean;
  onNew: () => void;
  onOpen: (id: number) => void;
}

export function TicketList({
  client,
  live,
  summary: { agents, deviceId, management },
  onNew,
  drafts,
  officeReady,
  onOpen,
}: TicketListProps) {
  const [filters, setFilters] = useState<TicketFilters>({});
  const [advanced, showFilters] = useState(false);
  function filterBy(patch: TicketFilters) {
    setFilters({ ...filters, ...patch });
    setOffset(0);
  }
  const activeFilters =
    !!filters.agentId || !!filters.goalId || filters.done !== undefined;
  const [offset, setOffset] = useState(0);
  const [filter, setFilter] = useState("");
  const [search, setSearch] = useState(false);
  const [decisions, setDecisions] = useState(false);
  // A new query has its own live store. Late pages cannot publish to it.
  const load = useCallback(
    () => client.tickets(offset, undefined, filter, decisions, filters),
    [client, offset, filter, decisions, filters],
  );
  const { data: board, error, ready } = useLive(load, live, "board");
  const { notice, busy, submit } = useSubmission(
    client,
    live,
    drafts,
    ready && officeReady,
    deviceId,
    () => {},
  );
  const backlog =
    board?.tickets.filter(
      (item) => item.status === "backlog" && hasAgent(item.agentId),
    ) ?? [];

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
          selected={!decisions && !activeFilters}
          onPress={() => {
            changeView(false);
            setFilters({});
          }}
        />
        <Button
          compact
          title={t.filters}
          icon="sliders"
          primary={advanced || activeFilters}
          onPress={() => showFilters(!advanced)}
        />
      </View>
      {advanced && (
        <ScrollView style={styles.filters} keyboardShouldPersistTaps="handled">
          <View style={shared.wrap}>
            {[false, true].map((value) => (
              <Choice
                key={String(value)}
                title={value ? t.doneTickets : t.openTickets}
                selected={filters.done === value}
                onPress={() =>
                  filterBy({ done: filters.done === value ? undefined : value })
                }
              />
            ))}
          </View>
          <Text style={shared.label}>{t.assignee}</Text>
          <View style={shared.wrap}>
            {[
              { id: "me", name: t.me },
              { id: "-", name: t.unassigned },
              ...agents,
            ].map(({ id, name }) => (
              <Choice
                key={id}
                title={name}
                selected={filters.agentId === id}
                onPress={() =>
                  filterBy({ agentId: filters.agentId === id ? undefined : id })
                }
              />
            ))}
          </View>
          {!!board?.goals?.length && <Text style={shared.label}>{t.goal}</Text>}
          <View style={shared.wrap}>
            {board?.goals?.map(({ id, name }) => (
              <Choice
                key={id}
                title={name}
                selected={filters.goalId === id}
                onPress={() =>
                  filterBy({ goalId: filters.goalId === id ? undefined : id })
                }
              />
            ))}
          </View>
        </ScrollView>
      )}
      {notice}
      {management && backlog.length > 1 && (
        <Button
          title={t.start + " · " + backlog.length}
          disabled={busy}
          onPress={() =>
            confirm(
              t.startWork,
              backlog
                .map((item) => "TASK-" + item.id + " · " + item.title)
                .join("\n"),
              () => submit({ type: "queue", tickets: backlog.map(revisionOf) }),
            )
          }
        />
      )}
      <ScrollView
        key={JSON.stringify([filter, decisions, offset, filters])}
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
          const owner = nameFor(ownerId(ticket), agents);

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
        onPress={onNew}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  filters: { maxHeight: 180 },
  container: { flex: 1, paddingHorizontal: 18, paddingVertical: 10, gap: 10 },
  action: { ...shared.caption, color: colors.peach, fontWeight: "600" },
});
