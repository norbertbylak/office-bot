import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  Text,
  View,
} from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import * as SecureStore from "expo-secure-store";
import * as Notifications from "expo-notifications";
import Feather from "@expo/vector-icons/Feather";
import { OfficeClient } from "@office-bot/client";
import { session, type Session, z } from "@office-bot/shared";
import { Pair } from "./Pair";
import { Chats, type Draft } from "./Chats";
import { Tickets } from "./Tickets";
import { Button, Header, c, s } from "./ui";
import { useConnection, useLive } from "./data";
import { explain, t } from "./strings";

const storeKey = "office.sessions.v1";
interface Saved {
  drafts: Map<string, Draft>;
  grant: Session;
  name: string;
}
const saved = z.array(z.object({ grant: session, name: z.string() }));
const same = (a: Session, b: Session) =>
  a.host === b.host && a.workspace === b.workspace;
interface Props {
  item: Saved;
  notification: { ticket: number; id: string } | undefined;
  offices: Saved[];
  choose: (item?: Saved) => void;
  forget: (item: Saved) => void;
}

function Office({ item, offices, choose, forget, notification }: Props) {
  const [client] = useState(() => new OfficeClient(item.grant));
  const live = useConnection(client);
  const load = useCallback(() => client.summary(), [client]);
  const { data, error } = useLive(load, live, "summary");
  const [page, setPage] = useState<"chats" | "tickets" | "offices">("chats");
  const [alert, setAlert] = useState("");
  const notifications = data?.notifications ?? false;
  const { refresh } = live;
  useEffect(() => {
    if (notification) {
      setPage("tickets");
      refresh();
    }
  }, [notification, refresh]);
  async function notify() {
    try {
      setAlert("");
      if (notifications) await client.call("notify", [null]);
      else {
        if (Platform.OS === "android")
          await Notifications.setNotificationChannelAsync("tickets", {
            name: t.tickets,
            importance: Notifications.AndroidImportance.HIGH,
          });
        if (!(await Notifications.requestPermissionsAsync()).granted)
          throw new Error();
        const { data: token } = await Notifications.getExpoPushTokenAsync();
        await client.call("notify", [token]);
      }
      live.refresh();
    } catch (e) {
      setAlert(explain(e));
    }
  }
  if (page === "offices" || live.status === "denied")
    return (
      <View style={s.flex}>
        <Header title={t.offices} back={() => setPage("chats")} />
        <ScrollView contentContainerStyle={s.body}>
          {live.status === "denied" && <Text style={s.err}>{t.denied}</Text>}
          {offices.map((row) => (
            <View
              key={row.grant.host + row.grant.workspace}
              style={[s.row, s.card]}
            >
              <Pressable
                style={s.flex}
                onPress={() => {
                  choose(row);
                  setPage("chats");
                }}
                accessibilityRole="button"
              >
                <Text style={[s.h2, { color: row === item ? c.mint : c.ink }]}>
                  {row.name}
                </Text>
                <Text style={s.sub}>{row.grant.endpoint}</Text>
              </Pressable>
              <Button
                title={t.forget}
                icon="trash-2"
                compact
                onPress={() =>
                  Alert.alert(t.forget, t.forgetHint, [
                    { text: t.cancel },
                    {
                      text: t.forget,
                      style: "destructive",
                      onPress: () => forget(row),
                    },
                  ])
                }
              />
            </View>
          ))}
          <Button
            primary
            icon="plus"
            title={t.newOffice}
            onPress={() => choose()}
          />
          {live.status === "online" && (
            <Button
              title={notifications ? t.disable : t.notify}
              icon="bell"
              onPress={() => void notify()}
            />
          )}
          {!!alert && <Text style={s.err}>{alert}</Text>}
        </ScrollView>
      </View>
    );
  return (
    <View style={s.flex}>
      <Pressable
        style={[s.row, s.head]}
        accessibilityRole="button"
        accessibilityLabel={t.offices}
        onPress={() => setPage("offices")}
      >
        <Feather name="box" color={c.peach} size={21} />
        <View style={[s.row, s.flex]}>
          <Text style={[s.name, { flexShrink: 1 }]} numberOfLines={1}>
            {data?.office.name ?? item.name}
          </Text>
          <Feather name="chevron-down" size={16} color={c.muted} />
        </View>
        <View
          style={{
            width: 7,
            height: 7,
            borderRadius: 4,
            backgroundColor: live.status === "online" ? c.mint : c.peach,
          }}
        />
        <Text
          style={[
            s.sub,
            { color: live.status === "online" ? c.mint : c.peach },
          ]}
        >
          {live.status === "online"
            ? t.online
            : live.status === "offline"
              ? t.reconnect
              : t.connecting}
        </Text>
      </Pressable>
      {!!error && (
        <Text style={s.err} onPress={() => live.refresh()}>
          {error} · {t.retry}
        </Text>
      )}
      {!!data?.waiting && (
        <Text style={[s.err, { color: c.peach }]}>{t.waiting}</Text>
      )}
      {!data && !error && <ActivityIndicator color={c.mint} />}
      {data && data.agents.length === 0 && (
        <View style={s.body}>
          <Text style={s.title}>{t.test}</Text>
          <Text style={s.text}>
            {t.updates} · {live.probe}
          </Text>
        </View>
      )}
      {data && data.agents.length > 0 && (
        <>
          <View
            style={[s.flex, { display: page === "chats" ? "flex" : "none" }]}
          >
            <Chats
              drafts={item.drafts}
              client={client}
              live={live}
              summary={data}
            />
          </View>
          <View
            style={[s.flex, { display: page === "tickets" ? "flex" : "none" }]}
          >
            <Tickets
              key={notification?.id}
              initialTicket={notification?.ticket}
              client={client}
              live={live}
              summary={data}
            />
          </View>
          <View style={s.tabs}>
            {(["chats", "tickets"] as const).map((tab) => {
              const color = page === tab ? c.peach : c.muted;
              return (
                <Pressable
                  key={tab}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: page === tab }}
                  onPress={() => setPage(tab)}
                  style={({ pressed }) => [
                    s.center,
                    s.row,
                    s.flex,
                    {
                      minHeight: 48,
                      borderRadius: 18,
                      opacity: pressed ? 0.7 : 1,
                      backgroundColor:
                        page === tab ? c.peach + "16" : "transparent",
                    },
                  ]}
                >
                  <Feather
                    name={tab === "chats" ? "message-circle" : "check-square"}
                    size={19}
                    color={color}
                  />
                  <Text style={{ fontWeight: "600", color }}>{t[tab]}</Text>
                </Pressable>
              );
            })}
          </View>
        </>
      )}
    </View>
  );
}

export function App() {
  const [offices, setOffices] = useState<Saved[]>();
  const [pairing, setPairing] = useState(false);
  useEffect(() => {
    void SecureStore.getItemAsync(storeKey)
      .then((value) =>
        setOffices(
          value
            ? saved
                .parse(JSON.parse(value))
                .map((row) => ({ ...row, drafts: new Map<string, Draft>() }))
            : [],
        ),
      )
      .catch(() => {
        Alert.alert(t.fail);
        setOffices([]);
      });
  }, []);
  async function update(next: Saved[]) {
    await SecureStore.setItemAsync(
      storeKey,
      JSON.stringify(next.map(({ grant, name }) => ({ grant, name }))),
      {
        keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
      },
    );
    setTarget(undefined);
    setOffices(next);
    setPairing(false);
  }
  async function accept(grant: Session) {
    const summary = await new OfficeClient(grant).summary();
    await update([
      { grant, name: summary.office.name, drafts: new Map() },
      ...(offices ?? []).filter((row) => !same(row.grant, grant)),
    ]);
  }
  async function forget(item: Saved) {
    await update((offices ?? []).filter((row) => row !== item));
    // Removing a saved connection must work even when its host is unreachable.
    await new OfficeClient(item.grant).call("disconnect").catch(() => {});
  }
  const response = Notifications.useLastNotificationResponse();
  const [target, setTarget] = useState<{
    host: string;
    workspace: string;
    ticket: number;
    id: string;
  }>();
  useEffect(() => {
    if (!response || !offices) return;
    const { identifier, content } = response.notification.request;
    const result = z
      .object({
        host: z.string(),
        workspace: z.string(),
        ticket: z.int().positive(),
      })
      .safeParse(content.data);
    Notifications.clearLastNotificationResponse();
    if (
      result.success &&
      offices.some(
        (item) =>
          item.grant.host === result.data.host &&
          item.grant.workspace === result.data.workspace,
      )
    ) {
      setTarget({ ...result.data, id: identifier });
      setPairing(false);
    }
  }, [response, offices]);
  const active =
    offices?.find(
      (item) =>
        item.grant.host === target?.host &&
        item.grant.workspace === target?.workspace,
    ) ?? offices?.[0];
  return (
    <SafeAreaProvider>
      <SafeAreaView style={s.screen}>
        <StatusBar barStyle="light-content" />
        <KeyboardAvoidingView
          style={s.flex}
          behavior={Platform.OS === "ios" ? "padding" : "height"}
        >
          {!offices ? (
            <ActivityIndicator color={c.mint} />
          ) : !active || pairing ? (
            <Pair
              onAccept={accept}
              back={active ? () => setPairing(false) : undefined}
            />
          ) : (
            <Office
              key={active.grant.host + active.grant.workspace}
              item={active}
              notification={target}
              offices={offices}
              choose={(item) =>
                item
                  ? void update([
                      item,
                      ...offices.filter((row) => row !== item),
                    ]).catch(() => Alert.alert(t.fail))
                  : setPairing(true)
              }
              forget={(item) =>
                void forget(item).catch(() => Alert.alert(t.fail))
              }
            />
          )}
        </KeyboardAvoidingView>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}
