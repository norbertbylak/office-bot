import { expect, it } from "vitest";
import { current, closeRoute, openRoute, type Detail } from "./routes";

const view = {
  thread: "first",
  location: { id: "home", kind: "private" },
  turns: [],
  more: false,
} as const;
const chat: Detail = {
  tab: "chats",
  chat: {
    ...view,
    view: { ...view, turns: [] },
    agent: { id: "mira", name: "Mira", avatar: 0, jobTitle: "" },
    focus: "earlier",
  },
};
const ticket: Detail = { tab: "tickets", screen: { kind: "details", id: 7 } };

it("returns through a related discussion to the original search result", () => {
  const initial = openRoute([], chat);
  const linked = openRoute(initial, ticket, initial[0]);
  const other = openRoute(
    linked,
    {
      tab: "chats",
      chat: { ...chat.chat, thread: "discussion" },
    },
    current(linked, "tickets"),
  );
  const back = closeRoute(other, current(other, "chats")!);
  expect(back.tab).toBe("tickets");
  const source = closeRoute(back.routes, current(back.routes, back.tab)!);
  expect(source.tab).toBe("chats");
  expect(source.routes[0]).toBe(initial[0]);
});

it("keeps independent views open and backs out of a cold notification to tickets", () => {
  const cold = openRoute([], ticket);
  expect(closeRoute(cold, cold[0]!)).toEqual({ tab: "tickets", routes: [] });
  const both = openRoute(cold, chat);
  expect(current(both, "tickets")).toBe(cold[0]);
  const back = closeRoute(both, current(both, "chats")!);
  expect(back.tab).toBe("chats");
  expect(back.routes).toEqual(cold);
});

it("returns to the same mounted source after revisiting it through a ticket", () => {
  const initial = openRoute([], chat);
  const linked = openRoute(initial, ticket, initial[0]);
  const again = openRoute(linked, chat, current(linked, "tickets"));
  const back = closeRoute(again, current(again, "chats")!);
  expect(back.tab).toBe("tickets");
  const source = closeRoute(back.routes, current(back.routes, "tickets")!);
  expect(source.routes).toEqual(initial);
});
