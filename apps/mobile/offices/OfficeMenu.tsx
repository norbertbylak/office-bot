import { useEffect, useState } from "react";
import {
  Alert,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { getIosPushNotificationServiceEnvironmentAsync } from "expo-application";
import type { OfficeClient } from "@office-bot/client";
import type { Live } from "../data";
import { explain, t } from "../strings";
import { Button, Header } from "../ui/Controls";
import { colors, shared } from "../ui/theme";
import { requestPushToken } from "./notifications";
import { officeKey, type SavedOffice } from "./useOffices";

export interface OfficeSelection {
  active: SavedOffice;
  offices: SavedOffice[];
  onChoose: (office: SavedOffice) => void;
  onForget: (office: SavedOffice) => void;
}

interface OfficeMenuProps extends OfficeSelection {
  client: OfficeClient;
  live: Live;
  notifications: boolean;
  onAdd: () => void;
  onBack: () => void;
}

export function OfficeMenu({
  active,
  offices,
  client,
  live,
  notifications,
  onChoose,
  onAdd,
  onForget,
  onBack,
}: OfficeMenuProps) {
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [supportsPush, setSupportsPush] = useState(Platform.OS !== "ios");

  useEffect(() => {
    if (Platform.OS === "ios") {
      // Check the installed profile, even if Metro is serving a different config.
      void getIosPushNotificationServiceEnvironmentAsync()
        .then((environment) => setSupportsPush(!!environment))
        .catch(() => setSupportsPush(false));
    }
  }, []);

  async function toggleNotifications() {
    setSaving(true);
    setError("");
    try {
      const token = notifications ? null : await requestPushToken();
      await client.call("notify", [token]);
      live.refresh();
    } catch (error) {
      setError(explain(error));
    } finally {
      setSaving(false);
    }
  }

  function confirmForget(office: SavedOffice) {
    Alert.alert(t.forget, t.forgetHint, [
      { text: t.cancel },
      { text: t.forget, style: "destructive", onPress: () => onForget(office) },
    ]);
  }

  return (
    <View style={shared.flex}>
      <Header title={t.offices} back={onBack} />
      <ScrollView contentContainerStyle={shared.body}>
        {live.status === "denied" && (
          <Text style={shared.error}>{t.denied}</Text>
        )}
        {offices.map((office) => (
          <View key={officeKey(office.grant)} style={[shared.row, shared.card]}>
            <Pressable
              style={shared.flex}
              accessibilityRole="button"
              onPress={office === active ? onBack : () => onChoose(office)}
            >
              <Text
                style={[shared.heading, office === active && styles.active]}
              >
                {office.name}
              </Text>
              <Text style={shared.caption}>{office.grant.endpoint}</Text>
            </Pressable>
            <Button
              title={t.forget}
              icon="trash-2"
              compact
              onPress={() => confirmForget(office)}
            />
          </View>
        ))}
        <Button primary icon="plus" title={t.newOffice} onPress={onAdd} />
        {live.status === "online" && (supportsPush || notifications) && (
          <Button
            title={notifications ? t.disable : t.notify}
            icon="bell"
            disabled={saving}
            onPress={() => void toggleNotifications()}
          />
        )}
        {!!error && <Text style={shared.error}>{error}</Text>}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  active: { color: colors.mint },
});
