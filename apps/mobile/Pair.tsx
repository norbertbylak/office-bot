import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  Text,
  View,
} from "react-native";
import { CameraView, useCameraPermissions } from "expo-camera";
import Feather from "@expo/vector-icons/Feather";
import { beginPairing, readInvitation } from "@office-bot/client";
import { type Session } from "@office-bot/shared";
import { Avatar, Button, Field, c, s } from "./ui";
import { explain, t } from "./strings";

interface Props {
  onAccept: (session: Session) => Promise<void>;
  back?: () => void;
}
function TeamIllustration() {
  return (
    <View
      accessible={false}
      style={[s.center, { flexDirection: "row", height: 128 }]}
    >
      <Text
        style={{
          position: "absolute",
          top: 4,
          left: 22,
          color: c.peach,
          fontSize: 23,
        }}
      >
        ✦
      </Text>
      <Text
        style={{
          position: "absolute",
          top: 0,
          right: 30,
          color: c.lilac,
          fontSize: 15,
        }}
      >
        ✦
      </Text>
      <View style={{ transform: [{ rotate: "-13deg" }] }}>
        <Avatar name="" index={1} size={78} />
      </View>
      <View
        style={{
          marginHorizontal: -10,
          marginBottom: 26,
          zIndex: 1,
          borderWidth: 5,
          borderColor: c.bg,
          borderRadius: 36,
        }}
      >
        <Avatar name="" index={0} size={96} />
      </View>
      <View style={{ transform: [{ rotate: "13deg" }] }}>
        <Avatar name="" index={4} size={78} />
      </View>
    </View>
  );
}

export function Pair({ onAccept, back }: Props) {
  const [permission, ask] = useCameraPermissions();
  const [mode, setMode] = useState<"welcome" | "scan" | "paste">("welcome");
  const [value, setValue] = useState("");
  const [offer, setOffer] = useState<{
    code: string;
    name: string;
    host: string;
  }>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const generation = useRef(0);
  const ready = useRef(true);
  useEffect(
    () => () => {
      generation.current++;
    },
    [],
  );

  function cancel() {
    generation.current++;
    ready.current = true;
    setOffer(undefined);
    setMode("welcome");
    setValue("");
    setBusy(false);
    setError("");
  }
  async function connect(data: string) {
    if (!ready.current) return;
    const run = ++generation.current;
    ready.current = false;
    setBusy(true);
    setMode("welcome");
    setValue("");
    setError("");
    try {
      const invite = readInvitation(data.trim(), "mobile");
      const pending = await beginPairing(
        invite,
        Platform.OS === "ios" ? "iPhone" : "Android",
      );
      if (run !== generation.current) return;
      setOffer({
        code: pending.code,
        name: invite.name,
        host: invite.endpoint,
      });
      while (run === generation.current) {
        await new Promise((resolve) => setTimeout(resolve, 1500));
        if (run !== generation.current) return;
        const grant = await pending.poll();
        if (grant && run === generation.current) {
          await onAccept(grant);
          return;
        }
      }
    } catch (error) {
      if (run !== generation.current) return;
      cancel();
      if (mode === "paste") setMode("paste");
      setError(explain(error));
    }
  }
  async function scan() {
    setError("");
    try {
      if (permission?.granted || (await ask()).granted) setMode("scan");
      else setError(t.allow);
    } catch {
      setError(t.allow);
    }
  }

  return (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={[s.center, { flexGrow: 1, padding: 26 }]}
    >
      <View style={{ width: "100%", maxWidth: 360, gap: 20 }}>
        {offer ? (
          <>
            <Feather
              style={{ alignSelf: "center" }}
              name="shield"
              size={40}
              color={c.mint}
            />
            <Text style={[s.title, s.centredText]}>{t.match}</Text>
            <View style={[s.panel, s.center, { paddingVertical: 28 }]}>
              <Text style={[s.h2, s.centredText]}>{offer.name}</Text>
              <Text style={[s.sub, s.centredText]}>{offer.host}</Text>
              <Text
                selectable
                style={[
                  s.title,
                  {
                    color: c.mint,
                    letterSpacing: 6,
                    marginTop: 8,
                    fontVariant: ["tabular-nums"],
                  },
                ]}
              >
                {offer.code}
              </Text>
            </View>
            <Text style={[s.sub, s.centredText]}>{t.confirm}</Text>
          </>
        ) : mode === "scan" ? (
          <>
            <Text style={[s.title, s.centredText]}>{t.scan}</Text>
            <View
              style={{
                borderRadius: 28,
                aspectRatio: 1,
                overflow: "hidden",
                borderWidth: 2,
                borderColor: c.peach,
              }}
            >
              <CameraView
                style={s.flex}
                barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
                onBarcodeScanned={(event) => void connect(event.data)}
              />
            </View>
            <Text style={[s.sub, s.centredText]}>{t.intro}</Text>
          </>
        ) : mode === "paste" ? (
          <>
            <Text style={[s.title, s.centredText]}>{t.paste}</Text>
            <Text style={[s.sub, s.centredText]}>{t.manual}</Text>
            <Field
              value={value}
              onChangeText={(text) => {
                setError("");
                setValue(text);
              }}
              placeholder={t.paste}
              maxLength={2000}
              autoCapitalize="none"
              autoCorrect={false}
              secureTextEntry
              returnKeyType="go"
              onSubmitEditing={() => {
                if (value.trim()) void connect(value);
              }}
            />
            <Button
              primary
              icon="arrow-right"
              title={t.connect}
              disabled={!value.trim() || busy}
              onPress={() => void connect(value)}
            />
          </>
        ) : (
          <>
            <TeamIllustration />
            <Text style={[s.title, s.centredText]}>{t.pair}</Text>
            <Text style={[s.text, s.centredText, { color: c.muted }]}>
              {t.intro}
            </Text>
            {busy ? (
              <ActivityIndicator color={c.peach} />
            ) : (
              <View style={{ gap: 6, marginTop: 10 }}>
                <Button
                  primary
                  icon="maximize"
                  title={t.scan}
                  onPress={() => void scan()}
                />
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    setMode("paste");
                    setError("");
                  }}
                  style={({ pressed }) => [
                    s.center,
                    s.row,
                    { minHeight: 48, opacity: pressed ? 0.65 : 1 },
                  ]}
                >
                  <Feather name="clipboard" color={c.muted} size={16} />
                  <Text style={s.sub}>{t.paste}</Text>
                </Pressable>
              </View>
            )}
          </>
        )}
        {error ? (
          <Text accessibilityRole="alert" style={[s.err, s.centredText]}>
            {error}
          </Text>
        ) : null}
        {(busy || mode !== "welcome" || back) && (
          <Button
            title={t.cancel}
            onPress={busy || mode !== "welcome" ? cancel : back!}
          />
        )}
      </View>
    </ScrollView>
  );
}
