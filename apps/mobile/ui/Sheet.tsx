import type { ReactNode, ComponentProps } from "react";
import Feather from "@expo/vector-icons/Feather";
import {
  Modal,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { t } from "../strings";
import { Button, Field } from "./Controls";
import { Transition } from "./Motion";
import { colors, shared, target } from "./theme";

interface SheetProps {
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
}

export function Sheet({ title, onClose, children, footer }: SheetProps) {
  return (
    <Modal
      transparent
      animationType="fade"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <KeyboardAvoidingView
        style={styles.backdrop}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
      >
        <Pressable
          onPress={onClose}
          accessibilityLabel={t.cancel}
          style={shared.flex}
        />
        <Transition style={styles.sheet}>
          <SafeAreaView edges={["bottom"]} style={shared.shrink}>
            <View style={styles.handle} />
            <View style={styles.head}>
              <Text style={[shared.heading, shared.flex]}>{title}</Text>
              <Button icon="x" title={t.cancel} compact onPress={onClose} />
            </View>
            <ScrollView
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
              contentContainerStyle={styles.body}
            >
              {children}
            </ScrollView>
            {footer && <View style={styles.footer}>{footer}</View>}
          </SafeAreaView>
        </Transition>
      </KeyboardAvoidingView>
    </Modal>
  );
}

interface OptionProps {
  title: string;
  hint?: string;
  icon?: ComponentProps<typeof Feather>["name"];
  leading?: ReactNode;
  selected?: boolean;
  onPress: () => void;
  disabled?: boolean;
  danger?: boolean;
}

export function Option({
  title,
  hint,
  icon,
  leading,
  selected,
  onPress,
  disabled,
  danger,
}: OptionProps) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={[title, hint].filter(Boolean).join(", ")}
      accessibilityState={{ selected, disabled }}
      style={({ pressed }) => [
        styles.option,
        pressed && styles.pressed,
        disabled && shared.pressed,
      ]}
    >
      {leading ??
        (icon && (
          <Feather
            name={icon}
            color={danger ? colors.coral : colors.muted}
            size={18}
          />
        ))}
      <View style={shared.flex}>
        <Text style={[shared.text, danger && styles.danger]}>{title}</Text>
        {!!hint && <Text style={shared.caption}>{hint}</Text>}
      </View>
      {selected && <Feather name="check" color={colors.peach} size={19} />}
    </Pressable>
  );
}

export function Search({
  placeholder,
  value,
  onChangeText,
  maxLength = 500,
  ...input
}: ComponentProps<typeof Field>) {
  return (
    <View style={styles.search}>
      <Feather name="search" color={colors.muted} size={17} />
      <Field
        placeholder={placeholder}
        value={value}
        onChangeText={onChangeText}
        returnKeyType="search"
        maxLength={maxLength}
        {...input}
        style={styles.field}
      />
      {!!value && (
        <Button
          compact
          title={t.resetSearch}
          icon="x"
          onPress={() => onChangeText?.("")}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "#04050799",
    justifyContent: "flex-end",
  },
  sheet: {
    maxHeight: "87%",
    backgroundColor: colors.sheet,
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    overflow: "hidden",
    width: "100%",
    maxWidth: 620,
    alignSelf: "center",
  },
  handle: {
    width: 38,
    height: 4,
    alignSelf: "center",
    marginTop: 9,
    backgroundColor: colors.line,
    borderRadius: 4,
  },
  head: {
    ...shared.row,
    paddingLeft: 20,
    paddingRight: 9,
    paddingVertical: 5,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
  },
  body: { paddingHorizontal: 18, paddingTop: 10, paddingBottom: 16, gap: 5 },
  footer: {
    padding: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
  },
  option: {
    ...shared.row,
    minHeight: target + 4,
    paddingHorizontal: 5,
    paddingVertical: 6,
    borderRadius: 12,
  },
  pressed: { backgroundColor: colors.raised },
  danger: { color: colors.coral },
  search: {
    ...shared.row,
    backgroundColor: colors.raised,
    paddingLeft: 14,
    borderRadius: 14,
    gap: 6,
    flexShrink: 1,
  },
  field: {
    ...shared.flex,
    backgroundColor: "transparent",
    paddingHorizontal: 3,
    paddingVertical: 6,
  },
});
