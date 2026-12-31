import { useState, type ReactNode } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { CameraView } from "expo-camera";
import Feather from "@expo/vector-icons/Feather";
import type { Session } from "@office-bot/shared";
import { t } from "../strings";
import { Button, Field } from "../ui/Controls";
import { colors, shared } from "../ui/theme";
import { usePairing } from "./usePairing";
import { Welcome } from "./Welcome";

interface InvitationFormProps {
  onConnect: (invitation: string) => void;
  onChange: () => void;
}

function InvitationForm({ onConnect, onChange }: InvitationFormProps) {
  const [value, setValue] = useState("");

  function submit() {
    if (value.trim()) {
      onConnect(value);
      setValue("");
    }
  }

  function edit(text: string) {
    onChange();
    setValue(text);
  }

  return (
    <>
      <Text style={styles.title}>{t.paste}</Text>
      <Text style={styles.hint}>{t.manual}</Text>
      <Field
        value={value}
        onChangeText={edit}
        placeholder={t.paste}
        maxLength={2000}
        autoCapitalize="none"
        autoCorrect={false}
        secureTextEntry
        returnKeyType="go"
        onSubmitEditing={submit}
      />
      <Button
        primary
        icon="arrow-right"
        title={t.connect}
        disabled={!value.trim()}
        onPress={submit}
      />
    </>
  );
}

interface PairProps {
  onAccept: (session: Session) => Promise<void>;
  back?: () => void;
}

export function Pair({ onAccept, back }: PairProps) {
  const { step, error, show, scan, connect, clearError } = usePairing(onAccept);
  const cancel = step.kind === "welcome" ? back : () => show("welcome");

  let content: ReactNode;
  switch (step.kind) {
    case "verify":
      content = (
        <>
          <Feather
            style={styles.shield}
            name="shield"
            size={40}
            color={colors.mint}
          />
          <Text style={styles.title}>{t.match}</Text>
          <View style={styles.offer}>
            <Text style={[shared.heading, shared.centeredText]}>
              {step.name}
            </Text>
            <Text style={styles.hint}>{step.host}</Text>
            <Text selectable style={styles.code}>
              {step.code}
            </Text>
          </View>
          <Text style={styles.hint}>{t.confirm}</Text>
        </>
      );
      break;
    case "scan":
      content = (
        <>
          <Text style={styles.title}>{t.scan}</Text>
          <View style={styles.camera}>
            <CameraView
              style={shared.flex}
              barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
              onBarcodeScanned={({ data }) => void connect(data)}
            />
          </View>
          <Text style={styles.hint}>{t.intro}</Text>
        </>
      );
      break;
    case "paste":
      content = (
        <InvitationForm
          onConnect={(value) => void connect(value)}
          onChange={clearError}
        />
      );
      break;
    case "welcome":
    case "connecting":
      content = (
        <Welcome
          connecting={step.kind === "connecting"}
          onScan={() => void scan()}
          onPaste={() => show("paste")}
        />
      );
  }

  return (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={styles.screen}
    >
      <View style={styles.content}>
        {content}
        {!!error && (
          <Text
            accessibilityRole="alert"
            style={[shared.error, shared.centeredText]}
          >
            {error}
          </Text>
        )}
        {cancel && <Button title={t.cancel} onPress={cancel} />}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { ...shared.center, flexGrow: 1, padding: 26 },
  content: { width: "100%", maxWidth: 360, gap: 20 },
  title: { ...shared.title, ...shared.centeredText },
  hint: { ...shared.caption, ...shared.centeredText },
  shield: { alignSelf: "center" },
  offer: { ...shared.panel, ...shared.center, paddingVertical: 28 },
  code: {
    ...shared.title,
    color: colors.mint,
    letterSpacing: 6,
    marginTop: 8,
    fontVariant: ["tabular-nums"],
  },
  camera: {
    borderRadius: 28,
    aspectRatio: 1,
    overflow: "hidden",
    borderWidth: 2,
    borderColor: colors.peach,
  },
});
