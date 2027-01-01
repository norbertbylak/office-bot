import { useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import Feather from "@expo/vector-icons/Feather";
import { groupSteps, workedSeconds } from "../../../src/shared/chat/activity";
import type { Conversation } from "@office-bot/shared";
import { colors, shared } from "../ui/theme";
import { Transition } from "../ui/Motion";
import { t } from "../strings";

type Turn = Conversation["turns"][number];
const names: Record<string, string> = {
  read: t.reading,
  edit: t.changesMade,
  tool: t.runTools,
  command: t.commands,
  search: t.lookups,
};

export function TurnActivity({ turn }: { turn: Turn }) {
  const running = turn.status === "running";
  const [expanded, toggle] = useState(false);
  const groups = groupSteps(turn.steps ?? []);
  const seconds = workedSeconds(turn.startedAt, turn.finishedAt);
  if (!running && !groups.length && seconds === null) {
    return null;
  }
  const elapsed =
    seconds === null ? t.activity : t.workedFor + " " + seconds + " s";
  const title = running ? t.typing : elapsed;
  const details = groups.length > 0;
  const visible = running && !expanded ? groups.slice(-1) : groups;

  return (
    <View style={styles.activity}>
      <Pressable
        disabled={!details}
        accessibilityRole={details ? "button" : "text"}
        accessibilityState={{ expanded }}
        style={styles.line}
        hitSlop={6}
        onPress={() => toggle(!expanded)}
      >
        {running && <ActivityIndicator color={colors.peach} size="small" />}
        <Text style={shared.caption}>{title}</Text>
        {details && (
          <Feather
            name={expanded ? "chevron-down" : "chevron-right"}
            size={14}
            color={colors.muted}
          />
        )}
      </Pressable>
      {(expanded || running) && details && (
        <Transition style={styles.log}>
          {visible.map(({ first, count, details: steps }) => (
            <View key={first.id} style={styles.step}>
              {names[first.kind] && (
                <Text style={styles.kind}>
                  {names[first.kind]}
                  {count > 1 ? " · " + count : ""}
                </Text>
              )}
              {(expanded ? steps : steps.slice(-1)).map((step) => (
                <Text
                  key={step.id}
                  selectable
                  numberOfLines={expanded ? undefined : 2}
                  style={[
                    shared.caption,
                    (step.kind === "summary" || step.kind === "comment") &&
                      styles.summary,
                  ]}
                >
                  {step.detail}
                </Text>
              ))}
            </View>
          ))}
        </Transition>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  activity: { gap: 6 },
  line: { ...shared.row, minHeight: 31, gap: 5, alignSelf: "flex-start" },
  log: {
    gap: 11,
    paddingLeft: 12,
    borderLeftWidth: 1,
    borderColor: colors.line,
  },
  step: { gap: 3 },
  kind: { fontSize: 13, fontWeight: "500", color: colors.ink },
  summary: { color: colors.lilac },
});
