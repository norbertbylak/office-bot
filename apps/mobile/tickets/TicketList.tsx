import type { TicketFilters } from "../../../src/shared/work/ticketSearch";
import { stageChange } from "../../../src/shared/work/editableFields";
import { groupByStage } from "../../../src/shared/work/ticketGroups";
import { revisionOf } from "../../../src/shared/work/revision";
import { useCallback, useState } from "react";
import Feather from "@expo/vector-icons/Feather";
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
import { ticketPageSize, type Summary, type Ticket } from "@office-bot/shared";
import { type Live, useLive } from "../data";
import type { Drafts } from "../drafts";
import { t } from "../strings";
import { Button } from "../ui/Controls";
import { Option, Search, Sheet } from "../ui/Sheet";
import { colors, shared, target } from "../ui/theme";
import { confirm } from "../ui/confirm";
import { BoardSection } from "./BoardSection";
import { useSubmission } from "./useSubmission";
import { Assignees, Goals } from "./TicketOptions";
import { nameFor, statusName } from "./TicketFields";

interface TicketListProps {
  client: OfficeClient;
  live: Live;
  summary: Summary;
  drafts: Drafts;
  officeReady: boolean;
  onNew: () => void;
  onOpen: (id: number) => void;
}
interface Filter extends TicketFilters {
  done: boolean;
  decisions: boolean;
  search: string;
  offset: number;
}
const initial: Filter = {
  done: false,
  decisions: false,
  search: "",
  offset: 0,
};

export function TicketList({
  client,
  live,
  summary: { agents, deviceId, management },
  onNew,
  drafts,
  officeReady,
  onOpen,
}: TicketListProps) {
  const [filter, setFilter] = useState(initial);
  const { offset, search, decisions, done, agentId, goalId } = filter;
  const [searching, setSearching] = useState(false);
  const [advanced, setAdvanced] = useState(false);
  const filtered = !!agentId || !!goalId || decisions;

  function change(patch: Partial<Filter>) {
    setFilter((current) => ({ ...current, offset: 0, ...patch }));
  }
  function choose(patch: Partial<Filter>) {
    change(patch);
    setAdvanced(false);
  }
  const load = useCallback(
    () =>
      client.tickets(offset, undefined, search, decisions, {
        done,
        agentId,
        goalId,
      }),
    [client, offset, search, decisions, done, agentId, goalId],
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
  const groups = board ? groupByStage(board.tickets, board.statuses) : [];
  function start(items: Ticket[]) {
    confirm(
      t.startWork,
      items.map((item) => "TASK-" + item.id + " · " + item.title).join("\n"),
      () => submit({ type: "queue", tickets: items.map(revisionOf) }),
    );
  }
  function open(id: number) {
    Keyboard.dismiss();
    onOpen(id);
  }

  function move(ticket: Ticket) {
    const status = ticket.status === "backlog" ? "todo" : "backlog";
    const destination = statusName(
      status,
      board?.statuses.find((item) => item.id === status)?.label,
    );
    confirm(
      "TASK-" + ticket.id + " · " + ticket.title,
      status === "todo" ? t.startWork : t.holdTicket,
      () => submit(stageChange(ticket, status)),
      false,
      t.move + " → " + destination,
    );
  }
  const emptyLabel = done ? t.none : t.noTickets;

  return (
    <View style={shared.flex}>
      <View style={styles.tools}>
        {searching ? (
          <>
            <View style={shared.flex}>
              <Search
                autoFocus
                value={search}
                placeholder={t.search}
                onChangeText={(value) => change({ search: value })}
              />
            </View>
            <Button
              compact
              title={t.cancel}
              icon="x"
              onPress={() => {
                change({ search: "" });
                setSearching(false);
              }}
            />
          </>
        ) : (
          <>
            <View style={styles.tabs}>
              {[false, true].map((value) => {
                const active = done === value;
                const count = value
                  ? board?.counts?.completed
                  : board?.counts?.open;

                return (
                  <Pressable
                    key={String(value)}
                    accessibilityState={{ selected: active }}
                    accessibilityRole="tab"
                    onPress={() => change({ done: value, decisions: false })}
                    style={({ pressed }) => [
                      styles.tab,
                      pressed && shared.pressed,
                    ]}
                  >
                    <Text
                      style={[styles.tabLabel, active && styles.current]}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                    >
                      {value ? t.doneTickets : t.openTickets}
                    </Text>
                    {count !== undefined && (
                      <Text style={[styles.count, active && styles.highlight]}>
                        {count}
                      </Text>
                    )}
                  </Pressable>
                );
              })}
            </View>
            <Button
              title={t.search}
              compact
              icon="search"
              onPress={() => setSearching(true)}
            />
            <Button
              title={t.filters}
              compact
              icon="sliders"
              onPress={() => setAdvanced(true)}
            />
            <Button
              title={t.newTicket}
              compact
              primary
              icon="plus"
              onPress={onNew}
              disabled={!board}
            />
          </>
        )}
      </View>
      {filtered && (
        <View style={styles.filters}>
          <Text numberOfLines={1} style={[shared.accent, shared.flex]}>
            {[
              decisions && t.needs,
              agentId &&
                (agentId === "-" ? t.unassigned : nameFor(agentId, agents)),
              goalId && board?.goals?.find((g) => g.id === goalId)?.name,
            ]
              .filter(Boolean)
              .join("  ·  ")}
          </Text>
          <Button
            title={t.clearFilters}
            icon="x"
            compact
            onPress={() =>
              change({
                agentId: undefined,
                goalId: undefined,
                decisions: false,
              })
            }
          />
        </View>
      )}
      {notice}
      {advanced && (
        <Sheet
          title={t.filters}
          onClose={() => setAdvanced(false)}
          footer={
            filtered && (
              <Button
                title={t.clearFilters}
                onPress={() =>
                  choose({
                    agentId: undefined,
                    goalId: undefined,
                    decisions: false,
                  })
                }
              />
            )
          }
        >
          <Option
            title={t.needs}
            icon="help-circle"
            selected={decisions}
            onPress={() => choose({ decisions: !decisions, done: false })}
          />
          <Text style={shared.label}>{t.assignee}</Text>
          <Option
            title={t.everyone}
            icon="users"
            selected={!agentId}
            onPress={() => choose({ agentId: undefined })}
          />
          <Assignees
            agents={agents}
            value={agentId === "-" ? null : agentId}
            onSelect={(id) => choose({ agentId: id ?? "-" })}
          />
          {!!board?.goals?.length && (
            <>
              <Text style={shared.label}>{t.goal}</Text>
              <Option
                title={t.allGoals}
                icon="layers"
                selected={!goalId}
                onPress={() => choose({ goalId: undefined })}
              />
              <Goals
                goals={board.goals}
                value={goalId}
                onSelect={(id) => choose({ goalId: id })}
              />
            </>
          )}
        </Sheet>
      )}
      <ScrollView
        key={JSON.stringify(filter)}
        contentContainerStyle={styles.list}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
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
        {board && !error && !groups.length && (
          <View style={styles.empty}>
            <Feather
              name={done ? "archive" : "check-circle"}
              size={34}
              color={colors.mint}
            />
            <Text style={shared.heading}>
              {filtered || search || offset ? t.noResult : emptyLabel}
            </Text>
            {!done && !filtered && !search && !offset && (
              <Button title={t.newTicket} icon="plus" onPress={onNew} />
            )}
          </View>
        )}
        {board &&
          groups.map((group) => (
            <BoardSection
              key={group.id}
              {...group}
              agents={agents}
              goals={goalId ? undefined : board.goals}
              total={board.counts?.groups[group.id]}
              batch={management}
              onOpen={open}
              onStart={start}
              onMove={move}
              busy={busy}
            />
          ))}
        <View style={shared.row}>
          {offset > 0 && (
            <Button
              title={t.previous}
              icon="arrow-left"
              onPress={() => change({ offset: offset - ticketPageSize })}
            />
          )}
          {board?.more && (
            <Button
              title={t.next}
              icon="arrow-right"
              onPress={() => change({ offset: offset + ticketPageSize })}
            />
          )}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  tools: { ...shared.row, paddingHorizontal: 15, paddingVertical: 8, gap: 0 },
  tabs: { ...shared.row, flex: 1, gap: 14, paddingRight: 4 },
  tab: { ...shared.row, minHeight: target, gap: 5, flexShrink: 1 },
  tabLabel: {
    fontSize: 15,
    fontWeight: "500",
    color: colors.muted,
    flexShrink: 1,
  },
  current: { fontWeight: "600", color: colors.ink },
  count: { fontSize: 12, fontVariant: ["tabular-nums"], color: colors.muted },
  highlight: {
    color: colors.peach,
    backgroundColor: colors.peach + "15",
    paddingVertical: 2,
    paddingHorizontal: 6,
    borderRadius: 8,
    overflow: "hidden",
  },
  list: { paddingHorizontal: 15, gap: 6, paddingBottom: 24 },
  empty: { ...shared.center, paddingVertical: 75, gap: 14 },
  filters: { ...shared.row, paddingLeft: 18, paddingRight: 8 },
});
