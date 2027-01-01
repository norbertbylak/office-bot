import { useCallback, useState, type ReactNode } from "react";
import {
  ActivityIndicator,
  PanResponder,
  Platform,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { OfficeClient } from "@office-bot/client";
import { Chats } from "../chats/Chats";
import { ChatThread } from "../chats/ChatThread";
import { Tickets } from "../tickets/Tickets";
import { useConnection, useLive } from "../data";
import { t } from "../strings";
import { pinned } from "../lan";
import { DetailContext } from "../ui/Controls";
import { colors, shared } from "../ui/theme";
import { OfficeMenu, type OfficeSelection } from "./OfficeMenu";
import { connectionLabels, OfficeHeader, OfficeTabs } from "./OfficeNavigation";
import type { TicketScreen } from "./routes";
import { useNavigation, type NavigationProps } from "./useNavigation";

interface OfficeProps extends OfficeSelection, NavigationProps {}

// Keep native scroll views laid out when switching sections, including on iOS.
interface ScreenProps {
  visible: boolean;
  children: ReactNode;
}

function Screen({ visible, children }: ScreenProps) {
  return (
    <View
      style={visible ? shared.flex : styles.hidden}
      pointerEvents={visible ? "auto" : "none"}
      accessibilityElementsHidden={!visible}
      importantForAccessibility={visible ? "auto" : "no-hide-descendants"}
    >
      {children}
    </View>
  );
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
  const nav = useNavigation(client, { page, onNavigate, notification });
  const { failure, openChat, navigate, back } = nav;
  const office = summary?.office.name ?? active.name;

  if (page === "offices" || live.status === "denied") {
    return (
      <OfficeMenu
        {...selection}
        client={client}
        live={live}
        notifications={summary?.notifications ?? false}
        onAdd={() => onNavigate("pairing")}
        onBack={() => navigate("chats")}
      />
    );
  }

  function openTicket(screen: Exclude<TicketScreen, { kind: "list" }>) {
    nav.open({ tab: "tickets", screen });
  }

  const other = page === "chats" ? "tickets" : "chats";
  const common = { client, live, drafts: active.drafts };
  const tickets = {
    client,
    live,
    onOpen: openTicket,
    onChat: openChat,
    onBack: back,
  };

  return (
    <View style={shared.flex} {...backGesture(nav.active ? back : undefined)}>
      {!nav.active ? (
        <OfficeHeader
          name={office}
          status={live.status}
          onPress={() => navigate("offices")}
        />
      ) : (
        live.status !== "online" && (
          <Text style={styles.waiting}>{connectionLabels[live.status]}</Text>
        )
      )}
      {!!error && (
        <Text style={shared.error} onPress={() => live.refresh()}>
          {error} · {t.retry}
        </Text>
      )}
      {!!summary?.waiting && <Text style={styles.waiting}>{t.waiting}</Text>}
      {nav.opening && <ActivityIndicator color={colors.mint} />}
      {failure && (
        <Text
          accessibilityRole="button"
          style={shared.error}
          onPress={() => openChat(failure.target)}
        >
          {failure.message === t.fail ? t.openFailed : failure.message} ·{" "}
          {t.retry}
        </Text>
      )}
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
          <Screen visible={!nav.active && page === "chats"}>
            <Chats {...common} summary={summary} onOpen={openChat} />
          </Screen>
          <Screen visible={!nav.active && page === "tickets"}>
            <Tickets {...tickets} summary={summary} screen={{ kind: "list" }} />
          </Screen>
          <DetailContext.Provider
            value={{ office, other, switchTab: () => navigate(other) }}
          >
            {nav.routes.map((route) => (
              <Screen key={route.key} visible={route === nav.active}>
                {route.tab === "chats" ? (
                  <ChatThread
                    {...common}
                    selected={route.chat}
                    onBack={back}
                    onStart={() =>
                      openChat({ agent: route.chat.agent, fresh: true })
                    }
                    onTicket={(id) => openTicket({ kind: "details", id })}
                  />
                ) : (
                  <Tickets
                    {...tickets}
                    summary={summary}
                    visible={route === nav.active}
                    screen={route.screen}
                  />
                )}
              </Screen>
            ))}
          </DetailContext.Provider>
          {!nav.active && <OfficeTabs active={page} onSelect={navigate} />}
        </>
      )}
    </View>
  );
}

function backGesture(back?: () => boolean) {
  return back && Platform.OS === "ios"
    ? PanResponder.create({
        onMoveShouldSetPanResponderCapture: (_, { x0, dx, dy }) =>
          x0 < 28 && dx > 10 && dx > Math.abs(dy) * 2,
        onPanResponderRelease: (_, { dx, dy }) => {
          if (dx > 65 && dx > Math.abs(dy) * 2) {
            back();
          }
        },
      }).panHandlers
    : {};
}

const styles = StyleSheet.create({
  hidden: { ...StyleSheet.absoluteFill, opacity: 0 },
  waiting: { ...shared.error, color: colors.peach },
});
