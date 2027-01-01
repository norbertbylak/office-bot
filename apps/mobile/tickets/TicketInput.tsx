import type { ReactNode } from "react";
import { StyleSheet, View, type TextInputProps } from "react-native";
import { Button, Field } from "../ui/Controls";
import { colors, shared } from "../ui/theme";

interface Props {
  input: TextInputProps;
  title: string;
  busy: boolean;
  valid: boolean;
  onSend: () => void;
  showLabel?: boolean;
  children?: ReactNode;
}

export function TicketInput({
  input,
  title,
  busy,
  valid,
  onSend,
  showLabel,
  children,
}: Props) {
  const send = (
    <Button
      primary
      disabled={busy || !valid}
      title={title}
      icon="arrow-up"
      compact={!showLabel}
      onPress={onSend}
    />
  );

  return (
    <View style={styles.box}>
      <View style={styles.row}>
        <Field {...input} style={styles.input} editable={!busy} multiline />
        {!showLabel && send}
      </View>
      {children}
      {showLabel && send}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    backgroundColor: colors.panel,
    borderRadius: 22,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
    padding: 7,
    gap: 6,
  },
  row: { ...shared.row, alignItems: "flex-end", gap: 4 },
  input: {
    ...shared.flex,
    backgroundColor: "transparent",
    paddingHorizontal: 10,
    maxHeight: 120,
  },
});
