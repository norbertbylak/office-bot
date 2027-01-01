import { useCallback, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { OfficeClient } from "@office-bot/client";
import { Chats } from "../chats/Chats";
import { Tickets } from "../tickets/Tickets";
import { useConnection, useLive } from "../data";
import { t } from "../strings";
import { pinned } from "../lan";
import { colors, shared } from "../ui/theme";
import { OfficeMenu, type OfficeSelection } from "./OfficeMenu";
import { OfficeHeader, OfficeTabs, type Page } from "./OfficeNavigation";
import type { TicketNotification } from "./notifications";

interface OfficeProps extends OfficeSelection {
  page: Exclude<Page, "pairing">;
  onNavigate: (page: Page) => void;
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
  const live = useConnection(client);
  const load = useCallback(() => client.summary(), [client]);
  const { data: summary, error } = useLive(load, live, "summary");

  const menuOpen = typeof page === "object";
  const tab = menuOpen ? page.menuFor : page;
  const menu = (
    <OfficeMenu
      {...selection}
      client={client}
      live={live}
      notifications={summary?.notifications ?? false}
      onAdd={() => onNavigate("pairing")}
      onBack={() => onNavigate(tab)}
    />
  );
  if (live.status === "denied") {
    return menu;
  }

  // Keep the draft and retry ID with their editor until the office changes.
  const workspace = (
    <View style={menuOpen ? styles.hidden : shared.flex}>
      <OfficeHeader
        name={summary?.office.name ?? active.name}
        status={live.status}
        onPress={() => onNavigate({ menuFor: tab })}
      />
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
          <View style={tab === "chats" ? shared.flex : styles.hidden}>
            <Chats
              drafts={active.drafts}
              client={client}
              live={live}
              summary={summary}
            />
          </View>
          <View style={tab === "tickets" ? shared.flex : styles.hidden}>
            <Tickets
              key={notification?.id}
              initialTicket={notification?.ticket}
              client={client}
              live={live}
              summary={summary}
            />
          </View>
          <OfficeTabs active={tab} onSelect={onNavigate} />
        </>
      )}
    </View>
  );

  return (
    <>
      {menuOpen && menu}
      {workspace}
    </>
  );
}

const styles = StyleSheet.create({
  hidden: { display: "none" },
  waiting: { ...shared.error, color: colors.peach },
});
