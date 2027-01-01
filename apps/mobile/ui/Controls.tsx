import { createContext, useContext } from "react";
import type { ComponentProps, ReactNode } from "react";
import Feather from "@expo/vector-icons/Feather";
import {
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputProps,
} from "react-native";
import { t } from "../strings";
import { Avatar } from "./Avatar";
import { avatarSize, colors, shared, target } from "./theme";

interface ButtonProps {
  title: string;
  icon?: ComponentProps<typeof Feather>["name"];
  onPress: () => void;
  primary?: boolean;
  compact?: boolean;
  disabled?: boolean;
}

export function Button({
  title,
  icon,
  onPress,
  primary,
  compact,
  disabled = false,
}: ButtonProps) {
  const color = primary ? colors.bg : colors.ink;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        compact && styles.compact,
        primary && styles.primary,
        pressed && shared.pressed,
        pressed && compact && !primary && styles.highlight,
        disabled && styles.disabled,
      ]}
    >
      {icon && <Feather name={icon} size={19} color={color} />}
      {!compact && <Text style={[styles.buttonText, { color }]}>{title}</Text>}
    </Pressable>
  );
}

export function Field({ style, ...props }: TextInputProps) {
  return (
    <TextInput
      selectionColor={colors.peach}
      placeholderTextColor={colors.muted}
      accessibilityLabel={props.placeholder}
      {...props}
      style={[styles.field, style]}
    />
  );
}

export const DetailContext = createContext<{
  office: string;
  other: "chats" | "tickets";
  switchTab: () => void;
  openMenu: () => void;
} | null>(null);

interface HeaderProps {
  title: string;
  avatar?: number;
  subtitle?: string;
  back: () => void;
  children?: ReactNode;
}

export function Header({
  title,
  avatar,
  subtitle,
  back,
  children,
}: HeaderProps) {
  const detail = useContext(DetailContext);
  const caption = subtitle || detail?.office;

  return (
    <View style={[shared.row, shared.head, detail && styles.detail]}>
      <Button icon="chevron-left" title={t.back} compact onPress={back} />
      {avatar !== undefined && (
        <Avatar name={title} index={avatar} size={avatarSize.header} />
      )}
      <View style={shared.flex}>
        <Text numberOfLines={1} style={shared.heading}>
          {title}
        </Text>
        {!!caption && (
          <Text
            accessibilityRole={detail ? "button" : undefined}
            onPress={detail?.openMenu}
            numberOfLines={1}
            style={shared.caption}
          >
            {caption}
          </Text>
        )}
      </View>
      {children}
      {detail && (
        <Button
          title={t[detail.other]}
          compact
          icon={detail.other === "chats" ? "message-circle" : "check-square"}
          onPress={detail.switchTab}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  detail: { gap: 6, paddingVertical: 4, paddingHorizontal: 8 },
  button: {
    ...shared.row,
    ...shared.center,
    minHeight: target,
    minWidth: target,
    maxWidth: "100%",
    paddingHorizontal: 16,
    paddingVertical: 8,
    backgroundColor: colors.raised,
    borderRadius: 13,
  },
  primary: { backgroundColor: colors.peach },
  compact: {
    paddingVertical: 0,
    paddingHorizontal: 0,
    borderRadius: target / 2,
    backgroundColor: "transparent",
  },
  highlight: { backgroundColor: colors.raised },
  disabled: { opacity: 0.4 },
  buttonText: { flexShrink: 1, fontSize: 15, fontWeight: "600" },
  field: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    fontSize: 16,
    color: colors.ink,
    backgroundColor: colors.raised,
    borderRadius: 12,
    minHeight: target,
  },
});
