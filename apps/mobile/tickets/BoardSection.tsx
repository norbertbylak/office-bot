import { movableStage } from "../../../src/shared/work/ticketGroups";
import { useState } from "react";
import Feather from "@expo/vector-icons/Feather";
import { View, Text, Pressable, StyleSheet } from "react-native";
import type { Ticket, Summary, Board } from "@office-bot/shared";
import { t } from "../strings";
import { Avatar } from "../ui/Avatar";
import { Button } from "../ui/Controls";
import { Transition } from "../ui/Motion";
import { colors, shared, target } from "../ui/theme";
import { StageMark } from "./StageMark";
import { nameFor, ownerId, requestLabel, statusName } from "./TicketFields";

interface RowProps {
  ticket: Ticket;
  agents: Summary["agents"];
  goal?: string;
  busy: boolean;
  onOpen: (id: number) => void;
  onStart: (items: Ticket[]) => void;
  onMove: (ticket: Ticket) => void;
}

function Row({
  ticket,
  agents,
  goal,
  busy,
  onOpen,
  onStart,
  onMove,
}: RowProps) {
  const owner = ownerId(ticket);
  const agent = agents.find((a) => a.id === owner);
  const action = ticket.question && requestLabel(ticket.question);
  const id = "TASK-" + ticket.id;
  const move =
    !busy && ticket.editable && movableStage(ticket.status)
      ? () => onMove(ticket)
      : undefined;

  return (
    <View style={styles.row}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={[
          id,
          ticket.title,
          goal,
          nameFor(owner, agents),
          action,
        ]
          .filter(Boolean)
          .join(", ")}
        style={({ pressed }) => [styles.main, pressed && shared.pressed]}
        onPress={() => onOpen(ticket.id)}
        onLongPress={move}
        accessibilityHint={move ? t.moveHint : undefined}
      >
        <View style={shared.flex}>
          <View style={styles.meta}>
            <Text style={styles.key}>{id}</Text>
            {!!goal && (
              <>
                <Feather name="target" size={11} color={colors.dim} />
                <Text numberOfLines={1} style={styles.goal}>
                  {goal}
                </Text>
              </>
            )}
            {!!action && (
              <Text style={styles.attention} numberOfLines={1}>
                {action}
              </Text>
            )}
          </View>
          <Text style={styles.title} numberOfLines={2}>
            {ticket.title}
          </Text>
        </View>
        {agent ? (
          <Avatar name={agent.name} index={agent.avatar} size={32} />
        ) : null}
        {!agent && owner === "me" && <Text style={styles.me}>{t.me}</Text>}
        {!owner && <Feather name="user-minus" color={colors.dim} size={15} />}
      </Pressable>
      {ticket.operation === "queue" && (
        <Button
          compact
          title={t.start + " " + id}
          icon="play"
          disabled={busy}
          onPress={() => onStart([ticket])}
        />
      )}
    </View>
  );
}

interface SectionProps extends Omit<RowProps, "ticket" | "goal"> {
  id: string;
  label: string;
  items: Ticket[];
  total?: number;
  goals: Board["goals"];
  batch: boolean;
}

export function BoardSection({
  id,
  label,
  items,
  total,
  goals,
  batch,
  ...row
}: SectionProps) {
  const [collapsed, toggle] = useState(false);
  const queued = batch ? items.filter((t) => t.operation === "queue") : [];
  const name = statusName(id, label === id ? undefined : label);

  return (
    <View>
      <View style={styles.bar}>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: !collapsed }}
          accessibilityLabel={name}
          accessibilityValue={{ text: String(total ?? items.length) }}
          onPress={() => toggle(!collapsed)}
          style={({ pressed }) => [styles.head, pressed && shared.pressed]}
        >
          <Feather
            name={collapsed ? "chevron-right" : "chevron-down"}
            color={colors.muted}
            size={15}
          />
          <StageMark status={id} />
          <Text style={styles.label}>{name}</Text>
          <Text style={styles.total}>{total ?? items.length}</Text>
        </Pressable>
        {!collapsed && queued.length > 1 && (
          <Pressable
            disabled={row.busy}
            accessibilityRole="button"
            accessibilityLabel={t.start + " · " + queued.length}
            onPress={() => row.onStart(queued)}
            style={({ pressed }) => [
              styles.start,
              (row.busy || pressed) && shared.pressed,
            ]}
          >
            <Feather name="play" size={13} color={colors.peach} />
            <Text style={styles.startText}>
              {t.start + " · " + queued.length}
            </Text>
          </Pressable>
        )}
      </View>
      {!collapsed && (
        <Transition style={styles.group}>
          {items.map((ticket, index) => (
            <View key={ticket.id}>
              {!!index && <View style={styles.divider} />}
              <Row
                ticket={ticket}
                goal={goals?.find((g) => g.id === ticket.goalId)?.name}
                {...row}
              />
            </View>
          ))}
        </Transition>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { ...shared.row, gap: 3 },
  head: { ...shared.row, flex: 1, minHeight: target, paddingLeft: 1, gap: 8 },
  label: { ...shared.name, flexShrink: 1, fontSize: 15 },
  total: { fontVariant: ["tabular-nums"], color: colors.muted, fontSize: 14 },
  start: { ...shared.row, minHeight: target, gap: 4, paddingHorizontal: 6 },
  startText: { color: colors.peach, fontSize: 13, fontWeight: "500" },
  group: {
    borderRadius: 17,
    borderColor: colors.line,
    borderWidth: StyleSheet.hairlineWidth,
    backgroundColor: colors.panel,
    overflow: "hidden",
  },
  row: { ...shared.row, gap: 0 },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.line,
    marginLeft: 14,
  },
  main: { ...shared.row, paddingHorizontal: 14, paddingVertical: 13, flex: 1 },
  meta: { ...shared.row, gap: 5, marginBottom: 4 },
  key: {
    fontSize: 12,
    letterSpacing: 0.3,
    color: colors.muted,
    marginRight: 4,
    fontVariant: ["tabular-nums"],
  },
  goal: { color: colors.muted, fontSize: 12, flexShrink: 1 },
  attention: {
    color: colors.peach,
    fontSize: 12,
    fontWeight: "500",
    flexShrink: 1,
    marginLeft: 3,
  },
  title: {
    fontSize: 16,
    lineHeight: 21,
    letterSpacing: -0.18,
    color: colors.ink,
    fontWeight: "500",
  },
  me: {
    fontWeight: "600",
    fontSize: 12,
    color: colors.peach,
    backgroundColor: colors.peach + "14",
    borderRadius: 12,
    paddingHorizontal: 9,
    paddingVertical: 6,
    overflow: "hidden",
  },
});
