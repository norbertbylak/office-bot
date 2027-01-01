import { Transition } from "../ui/Motion";
import type { DesktopAction } from "../../../src/shared/chat/desktop";
import { OfficeTools } from "../management/OfficeTools";
import { LocalTickets } from "../tickets/LocalTickets";
import {
  useCallback,
  useSyncExternalStore,
  useState,
  type ReactNode,
} from "react";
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
import { useTicketBoard } from "../tickets/useTicketBoard";
import { TicketList } from "../tickets/TicketList";
import { Tickets } from "../tickets/Tickets";
import { useConnection, useLive } from "../data";
import { t } from "../strings";
import { pinned } from "../lan";
import { DetailContext } from "../ui/Controls";
import { colors, shared } from "../ui/theme";
import { OfficeMenu, type OfficeSelection } from "./OfficeMenu";
import {
  connectionLabels,
  OfficeHeader,
  OfficeTabs,
  type Tab,
} from "./OfficeNavigation";
import type { TicketScreen } from "./routes";
import { useNavigation, type NavigationProps } from "./useNavigation";

interface OfficeProps extends OfficeSelection, Omit<NavigationProps, "page"> {
  page: NavigationProps["page"] | undefined;
}

// Keep native scroll views laid out when switching sections, including on iOS.
interface ScreenProps {
  visible: boolean;
  children: ReactNode;
  detail?: boolean;
}

function Screen({ visible, children, detail }: ScreenProps) {
  return (
    <View
      style={visible ? shared.flex : styles.hidden}
      pointerEvents={visible ? "auto" : "none"}
      accessibilityElementsHidden={!visible}
      importantForAccessibility={visible ? "auto" : "no-hide-descendants"}
    >
      <Transition
        visible={visible}
        style={shared.flex}
        axis={detail ? "horizontal" : "vertical"}
      >
        {children}
      </Transition>
    </View>
  );
}

export function Office({
  page: destination,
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
  const load = useCallback(async () => {
    const { drafts } = active;
    const summary = await client.summary(undefined, [
      ...drafts.readChats().keys(),
    ]);
    for (const { id, agentId } of summary.draftThreads ?? []) {
      const address = drafts.localChat(agentId, id, false);
      if (address) {
        drafts.chats.set(id, address);
      }
    }

    return summary;
  }, [active, client]);
  const { data: summary, error, ready } = useLive(load, live, "summary");

  const [tools, setTools] = useState<DesktopAction | true>();
  function openTools(proposal?: DesktopAction) {
    setTools(proposal ?? true);
  }

  const list = useTicketBoard(client, live);
  const [initialTab, setInitialTab] = useState<Tab>();
  // Resolve once per office. Reconnects and later board events must not move the user.
  if (!initialTab && !destination) {
    if (
      error ||
      list.error ||
      live.status === "offline" ||
      summary?.agents.length === 0
    ) {
      setInitialTab("chats");
    } else if (list.board) {
      const completedOnly =
        !list.board.tickets.length && !!list.board.counts?.completed;
      if (completedOnly) {
        list.change({ done: true });
      }
      setInitialTab(
        completedOnly || list.board.tickets.length ? "tickets" : "chats",
      );
    }
  }
  const page = destination ?? initialTab ?? "chats";
  const nav = useNavigation(
    client,
    { page, onNavigate, notification },
    active.drafts,
    live.status !== "online",
  );
  const { failure, openChat, navigate, back } = nav;
  const office = summary?.office.name ?? active.name;

  const tab = typeof page === "string" ? page : page.menuFor;
  const menu = typeof page !== "string" || live.status === "denied";
  const chat = nav.active?.tab === "chats" ? nav.active.chat : undefined;
  function openTicket(screen: TicketScreen) {
    nav.open({ tab: "tickets", screen });
  }

  const other = tab === "chats" ? "tickets" : "chats";
  const common = { client, live, drafts: active.drafts };
  const tickets = {
    ...common,
    officeReady: ready,
    onOpen: openTicket,
    onChat: openChat,
    onBack: back,
  };

  if (!destination && !initialTab && !menu) {
    return (
      <View style={[shared.flex, shared.center]}>
        <ActivityIndicator color={colors.mint} />
      </View>
    );
  }

  return (
    <>
      {menu && (
        <OfficeMenu
          {...selection}
          client={client}
          live={live}
          notifications={summary?.notifications ?? false}
          onAdd={() => onNavigate("pairing")}
          onBack={() => navigate(tab)}
        />
      )}
      {!menu && tools && summary && (
        <OfficeTools
          {...common}
          summary={summary}
          back={() => setTools(undefined)}
          proposal={tools === true ? undefined : tools}
          selected={chat && { agentId: chat.agent.id, thread: chat.thread }}
        />
      )}
      <Screen visible={!menu && !tools}>
        <View
          style={shared.flex}
          {...backGesture(nav.active ? back : undefined)}
        >
          {!nav.active ? (
            <OfficeHeader
              name={office}
              status={live.status}
              onPress={() => navigate({ menuFor: tab })}
            >
              <OfficeTabs active={tab} onSelect={navigate} />
            </OfficeHeader>
          ) : (
            live.status !== "online" && (
              <Text style={styles.waiting}>
                {connectionLabels[live.status]}
              </Text>
            )
          )}
          {draftError && <Text style={shared.error}>{t.draftError}</Text>}
          {!!error && (
            <Text style={shared.error} onPress={() => live.refresh()}>
              {error} · {t.retry}
            </Text>
          )}
          {!!summary?.waiting && (
            <Text style={styles.waiting}>{t.waiting}</Text>
          )}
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
          {!summary && live.status === "online" && !error && (
            <ActivityIndicator color={colors.mint} />
          )}
          {summary && summary.agents.length === 0 && (
            <View style={shared.body}>
              <Text style={shared.title}>{t.test}</Text>
              <Text style={shared.text}>
                {t.updates} · {live.probe}
              </Text>
            </View>
          )}
          {(!summary || summary.agents.length > 0) && (
            <>
              <Screen visible={!nav.active && tab === "chats"}>
                <Chats
                  {...common}
                  onTicket={(id) => openTicket({ kind: "details", id })}
                  onTools={openTools}
                  officeReady={ready}
                  summary={summary}
                  onOpen={openChat}
                />
              </Screen>
              <Screen visible={!nav.active && tab === "tickets"}>
                {summary ? (
                  <TicketList
                    {...common}
                    officeReady={ready}
                    summary={summary}
                    list={list}
                    onNew={() => openTicket({ kind: "edit" })}
                    onOpen={(id) => openTicket({ kind: "details", id })}
                  />
                ) : (
                  <LocalTickets drafts={active.drafts} />
                )}
              </Screen>
              <DetailContext.Provider
                value={{
                  office,
                  other,
                  openMenu: () => navigate({ menuFor: tab }),
                  switchTab: () => navigate(other),
                }}
              >
                {summary &&
                  nav.routes.map((route) => (
                    <Screen
                      detail
                      key={route.key}
                      visible={route === nav.active}
                    >
                      {route.tab === "chats" ? (
                        <ChatThread
                          {...common}
                          selected={route.chat}
                          onTools={openTools}
                          agents={summary.agents}
                          officeReady={ready}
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
            </>
          )}
        </View>
      </Screen>
    </>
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
