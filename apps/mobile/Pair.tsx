import { useEffect, useRef, useState } from "react";
import { Platform, ScrollView, Text, View } from "react-native";
import { CameraView, useCameraPermissions } from "expo-camera";
import Feather from "@expo/vector-icons/Feather";
import { beginPairing, readInvitation } from "@office-bot/client";
import { type Session } from "@office-bot/shared";
import { Button, Field, c, s } from "./ui";
import { explain, t } from "./strings";

interface Props {
  onAccept: (session: Session) => Promise<void>;
  back?: () => void;
}
export function Pair({ onAccept, back }: Props) {
  const [permission, ask] = useCameraPermissions();
  const [scan, setScan] = useState(false);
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
    setScan(false);
    setBusy(false);
    setError("");
  }
  async function connect(data: string) {
    if (!ready.current) return;
    const run = ++generation.current;
    ready.current = false;
    setBusy(true);
    setScan(false);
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
      setValue("");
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
      setError(explain(error));
    }
  }
  return (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={[s.body, { paddingTop: 42, gap: 20 }]}
    >
      <View style={s.row}>
        <View
          style={[
            s.center,
            {
              backgroundColor: c.mint,
              borderRadius: 14,
              width: 38,
              height: 38,
            },
          ]}
        >
          <Feather name="box" size={23} color={c.bg} />
        </View>
        <Text style={s.h2}>Office Bot</Text>
      </View>
      <Text style={s.title}>{offer ? t.match : t.pair}</Text>
      <Text style={s.text}>{offer ? t.confirm : t.intro}</Text>
      {offer ? (
        <View style={[s.panel, s.center, { paddingVertical: 36 }]}>
          <Text style={s.h2}>{offer.name}</Text>
          <Text style={s.sub}>{offer.host}</Text>
          <Text
            selectable
            style={[
              s.title,
              { color: c.mint, letterSpacing: 6, marginVertical: 16 },
            ]}
          >
            {offer.code}
          </Text>
        </View>
      ) : scan ? (
        <View style={{ borderRadius: 24, aspectRatio: 1, overflow: "hidden" }}>
          <CameraView
            style={s.flex}
            barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
            onBarcodeScanned={(event) => void connect(event.data)}
          />
        </View>
      ) : (
        <>
          <Button
            primary
            icon="maximize"
            title={t.scan}
            disabled={busy}
            onPress={() => {
              if (permission?.granted) setScan(true);
              else
                void ask().then(
                  (p) => (p.granted ? setScan(true) : setError(t.allow)),
                  () => setError(t.allow),
                );
            }}
          />
          <Field
            value={value}
            onChangeText={setValue}
            placeholder={t.paste}
            maxLength={2000}
            autoCapitalize="none"
            autoCorrect={false}
            secureTextEntry
          />
          <Button
            icon="arrow-right"
            title={t.connect}
            disabled={!value.trim() || busy}
            onPress={() => void connect(value)}
          />
        </>
      )}
      {error ? (
        <Text accessibilityRole="alert" style={s.err}>
          {error}
        </Text>
      ) : null}
      {(busy || scan || back) && (
        <Button title={t.cancel} onPress={busy || scan ? cancel : back!} />
      )}
    </ScrollView>
  );
}
