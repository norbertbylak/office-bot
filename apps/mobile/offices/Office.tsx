import { useCallback, useState, useSyncExternalStore } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { OfficeClient } from "@office-bot/client";
import { Chats } from "../chats/Chats";
import { Tickets } from "../tickets/Tickets";
import { useConnection, useLive } from "../data";
import { t } from "../strings";
import { pinned } from "../lan";
import { colors, shared } from "../ui/theme";
import { OfficeMenu, type OfficeSelection } from "./OfficeMenu";
import { OfficeHeader, OfficeTabs, type Tab } from "./OfficeNavigation";
import type { TicketNotification } from "./notifications";

interface OfficeProps extends OfficeSelection {
  page: Tab | "offices";
  onNavigate: (page: Tab | "offices" | "pairing") => void;
  notification?: Pick<TicketNotification, "ticket" | "id">;
}

export function Office({
  page,
  onNavigate,
  notification,
  ...selection
}: OfficeProps) {
  const { active } = selection;
  const [client] = useState(() => new OfficeClient(active.grant, pinned));
  const draftError = useSyncExternalStore(
    active.drafts.subscribe,
    () => active.drafts.failed,
  );
  const live = useConnection(client);
  const load = useCallback(
    () => client.summary(undefined, [...active.drafts.readChats().keys()]),
    [active.drafts, client],
  );
  const { data: summary, error } = useLive(load, live, "summary");

  if (page === "offices" || live.status === "denied") {
    return (
      <OfficeMenu
        {...selection}
        client={client}
        live={live}
        notifications={summary?.notifications ?? false}
        onAdd={() => onNavigate("pairing")}
        onBack={() => onNavigate("chats")}
      />
    );
  }

  return (
    <View style={shared.flex}>
      <OfficeHeader
        name={summary?.office.name ?? active.name}
        status={live.status}
        onPress={() => onNavigate("offices")}
      />
      {live.status !== "online" && (
        <Text style={styles.waiting}>{t.stale}</Text>
      )}
      {draftError && <Text style={shared.error}>{t.draftError}</Text>}
      {!!error && (
        <Text style={shared.error} onPress={() => live.refresh()}>
          {error} · {t.retry}
        </Text>
      )}
      {!!summary?.waiting && <Text style={styles.waiting}>{t.waiting}</Text>}
      {!summary && !error && <ActivityIndicator color={colors.mint} />}
      {summary && summary.agents.length === 0 && (
        <View style={shared.body}>
          <Text style={shared.title}>{t.test}</Text>
          <Text style={shared.text}>
            {t.updates} · {live.probe}
          </Text>
        </View>
      )}
      {summary && summary.agents.length > 0 && (
        <>
          {/* Keep both editors mounted when switching tabs. */}
          <View style={page === "chats" ? shared.flex : styles.hidden}>
            <Chats
              drafts={active.drafts}
              client={client}
              live={live}
              summary={summary}
            />
          </View>
          <View style={page === "tickets" ? shared.flex : styles.hidden}>
            <Tickets
              key={notification?.id}
              drafts={active.drafts}
              initialTicket={notification?.ticket}
              client={client}
              live={live}
              summary={summary}
            />
          </View>
          <OfficeTabs active={page} onSelect={onNavigate} />
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  hidden: { display: "none" },
  waiting: { ...shared.error, color: colors.peach },
});
