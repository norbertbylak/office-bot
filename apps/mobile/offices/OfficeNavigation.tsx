import { useState, type ReactNode } from "react";
import { Slider } from "../ui/Motion";
import Feather from "@expo/vector-icons/Feather";
import { Pressable, StyleSheet, Text, View } from "react-native";
import type { ConnectionState } from "@office-bot/client";
import { t } from "../strings";
import { colors, shared } from "../ui/theme";

export const connectionLabels = {
  online: t.online,
  offline: t.reconnect,
  connecting: t.connecting,
  denied: t.denied,
};

interface OfficeHeaderProps {
  name: string;
  status: ConnectionState;
  onPress: () => void;
  children: ReactNode;
}

export function OfficeHeader({
  name,
  status,
  onPress,
  children,
}: OfficeHeaderProps) {
  return (
    <View style={styles.bar}>
      <Pressable
        style={({ pressed }) => [styles.office, pressed && shared.pressed]}
        accessibilityRole="button"
        accessibilityLabel={t.offices}
        accessibilityValue={{ text: name + ", " + connectionLabels[status] }}
        onPress={onPress}
      >
        <View style={styles.brand}>
          <Feather name="box" color={colors.peach} size={19} />
          <View
            style={[
              styles.dot,
              {
                backgroundColor:
                  status === "online" ? colors.mint : colors.peach,
              },
            ]}
          />
        </View>
        <Text numberOfLines={1} style={styles.name}>
          {name}
        </Text>
        <Feather name="chevron-down" size={14} color={colors.muted} />
      </Pressable>
      {children}
    </View>
  );
}

const tabs = ["chats", "tickets"] as const;

export type Tab = (typeof tabs)[number];

export type Page = Tab | { menuFor: Tab } | "pairing";

interface OfficeTabsProps {
  active: Tab;
  onSelect: (tab: Tab) => void;
}

export function OfficeTabs({ active, onSelect }: OfficeTabsProps) {
  const [width, measure] = useState(0);

  return (
    <View
      style={styles.tabs}
      onLayout={(e) => measure(e.nativeEvent.layout.width / 2)}
    >
      <Slider
        width={width}
        second={active === "tickets"}
        style={styles.selection}
      />
      {tabs.map((id) => {
        const selected = active === id;

        return (
          <Pressable
            key={id}
            accessibilityRole="tab"
            accessibilityLabel={t[id]}
            accessibilityState={{ selected }}
            onPress={() => onSelect(id)}
            style={({ pressed }) => [styles.tab, pressed && shared.pressed]}
          >
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              maxFontSizeMultiplier={1.35}
              style={[styles.label, selected && styles.selected]}
            >
              {t[id]}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    ...shared.row,
    paddingHorizontal: 16,
    paddingVertical: 6,
    justifyContent: "space-between",
    minHeight: 56,
  },
  office: { ...shared.row, flex: 1, minHeight: 44, gap: 8 },
  brand: {
    ...shared.center,
    width: 32,
    height: 32,
    borderRadius: 11,
    backgroundColor: colors.peach + "14",
  },
  dot: {
    position: "absolute",
    bottom: -1,
    right: -1,
    width: 10,
    height: 10,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: colors.bg,
  },
  name: { ...shared.heading, flexShrink: 1, letterSpacing: -0.45 },
  tabs: {
    ...shared.row,
    gap: 0,
    width: "48%",
    maxWidth: 215,
    minHeight: 44,
    backgroundColor: colors.panel,
    borderRadius: 24,
  },
  selection: {
    position: "absolute",
    top: 3,
    bottom: 3,
    left: 0,
    borderColor: colors.panel,
    borderWidth: 2,
    borderRadius: 22,
    backgroundColor: "#383a40",
  },
  tab: { ...shared.center, flex: 1, minHeight: 44, paddingHorizontal: 7 },
  label: { fontSize: 14, color: colors.muted, fontWeight: "500" },
  selected: { color: colors.ink, fontWeight: "600" },
});
