import type { Summary, Ticket } from "@office-bot/shared";
import type { SelectedChat } from "../chats/ChatThread";
import type { Tab } from "./OfficeNavigation";

// Pin the revision that was opened for editing, even if a newer one arrives.
export type TicketScreen =
  | { kind: "list" }
  | { kind: "details"; id: number }
  | { kind: "edit"; original?: Ticket };

export interface ChatTarget {
  agent: Summary["agents"][number];
  thread?: string;
  focus?: string;
  fresh?: boolean;
}

export type Detail =
  | { tab: "chats"; chat: SelectedChat }
  | { tab: "tickets"; screen: Exclude<TicketScreen, { kind: "list" }> };

export type Route = Detail & { key: string; from?: string; previous?: Route };

export function current(routes: Route[], tab: Tab) {
  return routes.findLast((route) => route.tab === tab);
}

function routeKey(detail: Detail) {
  if (detail.tab === "chats") return "chat/" + detail.chat.thread;
  const screen = detail.screen;
  return screen.kind === "details"
    ? "ticket/" + screen.id
    : "edit/" + (screen.original?.id ?? "new");
}

// Links can revisit a mounted screen. Keep a single editor for each destination.
export function openRoute(
  routes: Route[],
  detail: Detail,
  source?: Route,
): Route[] {
  const key = routeKey(detail);
  if (key === source?.key) return routes;
  const previous = routes.find((route) => route.key === key);
  return [
    ...routes.filter((route) => route !== previous),
    { ...(previous ?? detail), key, from: source?.key, previous },
  ];
}

export function closeRoute(routes: Route[], route: Route) {
  const remaining = routes.filter((item) => item.key !== route.key);
  if (route.previous) {
    remaining.push(route.previous);
  }
  const source = remaining.find((item) => item.key === route.from);
  if (!source) return { routes: remaining, tab: route.tab };
  return {
    routes: [...remaining.filter((item) => item !== source), source],
    tab: source.tab,
  };
}
