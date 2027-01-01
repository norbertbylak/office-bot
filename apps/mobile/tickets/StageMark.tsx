import type { ComponentProps } from "react";
import Feather from "@expo/vector-icons/Feather";
import { ActivityIndicator, View, StyleSheet } from "react-native";
import { isBuiltInStage, type StageId } from "../../../src/shared/work/tickets";
import { colors } from "../ui/theme";

const marks = {
  question: ["help-circle", colors.peach],
  consulting: ["message-circle", colors.lilac],
  running: ["loader", colors.peach],
  review: ["git-pull-request", colors.lilac],
  merge: ["git-merge", colors.mint],
  done: ["check-circle", colors.mint],
  blocked: ["pause-circle", colors.coral],
  waiting: ["clock", colors.lilac],
  todo: ["circle", colors.muted],
  backlog: ["circle", colors.muted],
} as const satisfies Record<
  StageId,
  readonly [ComponentProps<typeof Feather>["name"], string]
>;

export function StageMark({ status }: { status: string }) {
  const [icon, color] = isBuiltInStage(status)
    ? marks[status]
    : ["disc" as const, colors.muted];
  if (status === "running") {
    return <ActivityIndicator size="small" color={color} />;
  }
  if (status === "backlog") {
    return <View style={styles.backlog} />;
  }

  return <Feather name={icon} color={color} size={16} />;
}

const styles = StyleSheet.create({
  backlog: {
    width: 15,
    height: 15,
    borderRadius: 8,
    borderColor: colors.muted,
    borderStyle: "dashed",
    borderWidth: 1.6,
  },
});
