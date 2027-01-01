import { useEffect, useRef, useState } from "react";
import { BackHandler, Keyboard } from "react-native";
import type { OfficeClient } from "@office-bot/client";
import { explain } from "../strings";
import type { Drafts } from "../drafts";
import type { Page } from "./OfficeNavigation";
import type { TicketNotification } from "./notifications";
import {
  closeRoute,
  current,
  openRoute,
  type ChatTarget,
  type Detail,
  type Route,
} from "./routes";

export interface NavigationProps {
  page: Exclude<Page, "pairing">;
  onNavigate: (page: Page) => void;
  notification?: Pick<TicketNotification, "ticket" | "id">;
}

export function useNavigation(
  client: OfficeClient,
  { page, onNavigate, notification }: NavigationProps,
  drafts?: Drafts,
  offline = false,
) {
  const [routes, setRoutes] = useState<Route[]>([]);
  const [previousPage, setPreviousPage] = useState(page);
  const [handled, setHandled] = useState<string>();
  const [opening, setOpening] = useState(false);
  const [failure, setFailure] = useState<{
    message: string;
    target: ChatTarget;
  }>();
  const request = useRef(0);
  const active = typeof page !== "string" ? undefined : current(routes, page);

  if (previousPage !== page) setPreviousPage(page);

  if (notification && notification.id !== handled) {
    // The notification selects Tickets in the same update. Back needs the page it replaced.
    const source =
      typeof previousPage !== "string"
        ? undefined
        : current(routes, previousPage);
    setHandled(notification.id);
    setRoutes(
      openRoute(
        routes,
        {
          tab: "tickets",
          screen: { kind: "details", id: notification.ticket },
        },
        source,
      ),
    );
    setFailure(undefined);
    setOpening(false);
  }

  useEffect(() => {
    function cancel() {
      request.current++;
    }

    return cancel;
  }, [notification]);

  function navigate(tab: NavigationProps["page"]) {
    Keyboard.dismiss();
    request.current++;
    setOpening(false);
    setFailure(undefined);
    onNavigate(tab);
  }

  function open(detail: Detail) {
    setRoutes(openRoute(routes, detail, active));
    navigate(detail.tab);
  }

  async function loadChat(target: ChatTarget) {
    const { agent, thread, focus, fresh } = target;
    const id = ++request.current;
    setOpening(true);
    setFailure(undefined);
    try {
      const cached =
        !fresh && !focus && drafts?.localChat(agent.id, thread, offline);
      if (cached) {
        open({ tab: "chats", chat: { ...cached, agent } });
        return;
      }
      const view = await client.chat(agent.id, thread, fresh, undefined, focus);
      if (request.current !== id) return;
      const address = {
        agentId: agent.id,
        thread: view.thread,
        location: view.location,
      };
      drafts?.chats.set(view.thread, address);
      drafts?.chats.set(agent.id, address);
      open({
        tab: "chats",
        chat: {
          agent,
          thread: view.thread,
          location: view.location,
          focus,
          view,
        },
      });
    } catch (error) {
      if (request.current !== id) return;
      setFailure({ message: explain(error), target });
      setOpening(false);
    }
  }

  function back() {
    if (!active) return false;
    const next = closeRoute(routes, active);
    setRoutes(next.routes);
    navigate(next.tab);
    return true;
  }

  useEffect(() => {
    if (!active) return;
    const subscription = BackHandler.addEventListener(
      "hardwareBackPress",
      back,
    );
    return () => subscription.remove();
  });

  function openChat(target: ChatTarget) {
    if (!opening) void loadChat(target);
  }

  return { routes, active, open, openChat, opening, failure, back, navigate };
}
