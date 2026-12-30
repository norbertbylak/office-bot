import Feather from "@expo/vector-icons/Feather";
import {
  Image,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputProps,
} from "react-native";
import type { ComponentProps } from "react";
import { t } from "./strings";
import { avatarModels } from "../../src/shared/office/avatars";
import bunny from "../../src/renderer/public/models/pets/portraits/bunny.png";
import cat from "../../src/renderer/public/models/pets/portraits/cat.png";
import dog from "../../src/renderer/public/models/pets/portraits/dog.png";
import pig from "../../src/renderer/public/models/pets/portraits/pig.png";
import tiger from "../../src/renderer/public/models/pets/portraits/tiger.png";
const portraits = { bunny, cat, dog, pig, tiger };

export const c = {
  bg: "#111215",
  panel: "#1e2025",
  line: "#32343a",
  ink: "#f4f1ea",
  muted: "#adb1ba",
  mint: "#9aeacb",
  peach: "#f5c99d",
  coral: "#ff9898",
  lilac: "#c2b1ff",
};
export const s = StyleSheet.create({
  flex: { flex: 1 },
  screen: { flex: 1, backgroundColor: c.bg },
  row: { flexDirection: "row", alignItems: "center", gap: 10 },
  body: { padding: 20, gap: 16 },
  centredText: { textAlign: "center" },
  title: { color: c.ink, fontSize: 31, letterSpacing: -1, fontWeight: "700" },
  h2: { color: c.ink, fontSize: 19, letterSpacing: -0.35, fontWeight: "600" },
  text: { fontSize: 16, lineHeight: 23, color: c.ink },
  name: { color: c.ink, fontSize: 16, lineHeight: 22, fontWeight: "600" },
  sub: { color: c.muted, fontSize: 14, lineHeight: 20 },
  label: {
    fontSize: 15,
    letterSpacing: -0.2,
    fontWeight: "600",
    color: c.muted,
    marginTop: 8,
  },
  err: { color: c.coral, paddingHorizontal: 18, paddingVertical: 8 },
  panel: { padding: 16, borderRadius: 20, gap: 10, backgroundColor: c.panel },
  card: {
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: c.line,
    gap: 6,
  },
  head: {
    minHeight: 50,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: c.line,
  },
  center: { alignItems: "center", justifyContent: "center" },
  form: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    fontSize: 16,
    color: c.ink,
    backgroundColor: c.panel,
    borderRadius: 16,
    minHeight: 48,
  },
  tabs: {
    paddingHorizontal: 16,
    gap: 6,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderColor: c.line,
    flexDirection: "row",
    paddingVertical: 8,
  },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
});

type ButtonProps = {
  title: string;
  icon?: ComponentProps<typeof Feather>["name"];
  onPress: () => void;
  primary?: boolean;
  compact?: boolean;
  disabled?: boolean;
};
export function Button({
  title,
  icon,
  onPress,
  primary,
  compact,
  disabled,
}: ButtonProps) {
  const color = primary ? c.bg : c.ink;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        s.row,
        s.center,
        {
          opacity: disabled ? 0.4 : pressed ? 0.65 : 1,
          minHeight: 46,
          minWidth: 46,
          paddingHorizontal: compact ? 10 : 16,
          backgroundColor: primary ? c.peach : c.panel,
          borderRadius: 16,
        },
      ]}
    >
      {icon && <Feather name={icon} size={19} color={color} />}
      {!compact && (
        <Text style={{ color, flexShrink: 1, fontSize: 15, fontWeight: "600" }}>
          {title}
        </Text>
      )}
    </Pressable>
  );
}
export function Field(props: TextInputProps) {
  return (
    <TextInput
      accessibilityLabel={props.placeholder}
      placeholderTextColor={c.muted}
      {...props}
      style={[s.form, props.style]}
    />
  );
}
interface AvatarProps {
  name: string;
  index?: number;
  size?: number;
}

export function Avatar({ name, index = 0, size = 48 }: AvatarProps) {
  const model = avatarModels[index % avatarModels.length];
  const color = [c.peach, c.lilac, c.mint, c.coral][index % 4] ?? c.peach;
  return (
    <View
      style={[
        s.center,
        {
          width: size,
          height: size,
          borderRadius: size * 0.32,
          borderWidth: 1,
          borderColor: color + "26",
          backgroundColor: color + "20",
        },
      ]}
    >
      {model ? (
        <Image
          accessible={false}
          source={portraits[model]}
          style={{ height: size * 0.88, width: size * 0.88 }}
          resizeMode="contain"
        />
      ) : (
        <Text style={{ color, fontSize: 21, fontWeight: "700" }}>
          {Array.from(name)[0]?.toUpperCase()}
        </Text>
      )}
    </View>
  );
}
interface HeaderProps {
  title: string;
  avatar?: number;
  subtitle?: string;
  back: () => void;
  children?: React.ReactNode;
}

export function Header({
  title,
  avatar,
  subtitle,
  back,
  children,
}: HeaderProps) {
  return (
    <View style={[s.row, s.head]}>
      <Button icon="chevron-left" title={t.back} compact onPress={back} />
      {avatar !== undefined && <Avatar name={title} index={avatar} size={38} />}
      <View style={s.flex}>
        <Text numberOfLines={1} style={s.h2}>
          {title}
        </Text>
        {!!subtitle && (
          <Text numberOfLines={1} style={s.sub}>
            {subtitle}
          </Text>
        )}
      </View>
      {children}
    </View>
  );
}
