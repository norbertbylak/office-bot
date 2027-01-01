import Feather from "@expo/vector-icons/Feather";
import { Pressable, StyleSheet, Text, View } from "react-native";
import type { Board, Summary, Ticket } from "@office-bot/shared";
import { stageLabel } from "../../../src/shared/work/stageLabels";
import { t, ticketStages } from "../strings";
import { Avatar } from "../ui/Avatar";
import { colors, shared } from "../ui/theme";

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

export function Owner({ agentId, agents }: OwnerProps) {
  const agent = agents.find((item) => item.id === agentId);
  const name = agent?.name ?? (agentId === "me" ? t.me : t.unassigned);

  return (
    <View style={styles.owner}>
      {agent ? (
        <Avatar index={agent.avatar} name={agent.name} size={25} />
      ) : (
        <Feather name="user" color={colors.muted} size={15} />
      )}
      <Text numberOfLines={1} style={[shared.caption, shared.flex]}>
        {name}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  owner: { ...shared.row, gap: 6 },
  choice: {
    ...shared.row,
    gap: 6,
    minHeight: 44,
    maxWidth: "100%",
    paddingHorizontal: 20,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: colors.line,
  },
  selected: {
    paddingHorizontal: 9,
    borderColor: colors.peach,
    backgroundColor: colors.peach + "18",
  },
  label: { ...shared.caption, flexShrink: 1, color: colors.ink },
  selectedLabel: { color: colors.peach },
});
