import Feather from "@expo/vector-icons/Feather";
import { Pressable, StyleSheet, Text, View } from "react-native";
import type { ConnectionState } from "@office-bot/client";
import { t } from "../strings";
import { colors, shared } from "../ui/theme";

const connectionLabels = {
  online: t.online,
  offline: t.reconnect,
  connecting: t.connecting,
  denied: t.denied,
};

interface OfficeHeaderProps {
  name: string;
  status: ConnectionState;
  onPress: () => void;
}

export function OfficeHeader({ name, status, onPress }: OfficeHeaderProps) {
  const color = status === "online" ? colors.mint : colors.peach;

  return (
    <Pressable
      style={[shared.row, shared.head]}
      accessibilityRole="button"
      accessibilityLabel={t.offices}
      onPress={onPress}
    >
      <Feather name="box" color={colors.peach} size={21} />
      <View style={[shared.row, shared.flex]}>
        <Text style={styles.name} numberOfLines={1}>
          {name}
        </Text>
        <Feather name="chevron-down" size={16} color={colors.muted} />
      </View>
      <View style={[styles.dot, { backgroundColor: color }]} />
      <Text style={[shared.caption, { color }]}>
        {connectionLabels[status]}
      </Text>
    </Pressable>
  );
}

const tabs = [
  { id: "chats", icon: "message-circle" },
  { id: "tickets", icon: "check-square" },
] as const;

export type Tab = (typeof tabs)[number]["id"];

export type Page = Tab | { menuFor: Tab } | "pairing";

interface OfficeTabsProps {
  active: Tab;
  onSelect: (tab: Tab) => void;
}

export function OfficeTabs({ active, onSelect }: OfficeTabsProps) {
  return (
    <View style={styles.tabs}>
      {tabs.map(({ id, icon }) => {
        const selected = id === active;
        const color = selected ? colors.peach : colors.muted;

        return (
          <Pressable
            key={id}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            onPress={() => onSelect(id)}
            style={({ pressed }) => [
              styles.tab,
              selected && styles.selected,
              pressed && styles.pressed,
            ]}
          >
            <Feather name={icon} size={19} color={color} />
            <Text style={[styles.tabLabel, { color }]}>{t[id]}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  name: { ...shared.name, flexShrink: 1 },
  dot: { width: 7, height: 7, borderRadius: 4 },
  tabs: {
    paddingHorizontal: 16,
    gap: 6,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
    flexDirection: "row",
    paddingVertical: 8,
  },
  tab: {
    ...shared.center,
    ...shared.row,
    flex: 1,
    minHeight: 48,
    borderRadius: 18,
  },
  selected: { backgroundColor: colors.peach + "16" },
  pressed: { opacity: 0.7 },
  tabLabel: { fontWeight: "600" },
});
