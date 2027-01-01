import Feather from "@expo/vector-icons/Feather";
import { Pressable, StyleSheet, Text, View } from "react-native";
import type { Board, Summary, Ticket } from "@office-bot/shared";
import { stageLabel } from "../../../src/shared/work/stageLabels";
import { t, ticketStages } from "../strings";
import { Avatar } from "../ui/Avatar";
import { avatarSize, colors, shared, target } from "../ui/theme";

export function requestLabel(question: NonNullable<Ticket["question"]>) {
  if (question.isOutput) {
    return t.reviewOutput;
  }
  if (question.requestType === "materials") {
    return t.provide;
  }

  return question.requestType === "decision" ? t.decide : t.respond;
}

export function statusName(id: string, label?: string) {
  return stageLabel(id, label, (stage) => ticketStages[stage]);
}

export function ticketStatus(ticket: Ticket, board?: Board) {
  const stage = board?.statuses.find(({ id }) => id === ticket.status);

  return statusName(ticket.status, stage?.label);
}

interface ChoiceProps {
  title: string;
  selected: boolean;
  onPress: () => void;
}

export function Choice({ title, selected, onPress }: ChoiceProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed }) => [
        styles.choice,
        selected && styles.selected,
        pressed && shared.pressed,
      ]}
    >
      {selected && <Feather name="check" size={16} color={colors.peach} />}
      <Text style={[styles.label, selected && styles.selectedLabel]}>
        {title}
      </Text>
    </Pressable>
  );
}

interface OwnerProps {
  agentId: Ticket["agentId"];
  agents: Summary["agents"];
}

export function ownerId(ticket: Ticket) {
  return ticket.question ? "me" : ticket.agentId;
}

export function nameFor(id: string | null, agents: Summary["agents"]) {
  if (!id) {
    return t.unassigned;
  }
  if (id === "me") {
    return t.me;
  }

  return agents.find((agent) => agent.id === id)?.name ?? t.removed;
}

export function Owner({ agentId, agents }: OwnerProps) {
  const agent = agents.find((item) => item.id === agentId);
  const name = nameFor(agentId, agents);

  return (
    <View style={styles.owner}>
      {agent ? (
        <Avatar
          index={agent.avatar}
          name={agent.name}
          size={avatarSize.author}
        />
      ) : (
        <Feather name="user" color={colors.muted} size={15} />
      )}
      <Text style={[shared.caption, shared.flex]}>{name}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  owner: { ...shared.row, gap: 6 },
  choice: {
    ...shared.row,
    gap: 6,
    minHeight: target,
    minWidth: target,
    paddingVertical: 10,
    maxWidth: "100%",
    paddingHorizontal: 14,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: colors.line,
  },
  selected: {
    borderColor: colors.peach,
    backgroundColor: colors.peach + "18",
  },
  label: { ...shared.text, flexShrink: 1, color: colors.ink },
  selectedLabel: { color: colors.peach },
});
