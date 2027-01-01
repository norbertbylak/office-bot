// @vitest-environment happy-dom
import { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { OfficeClient } from "@office-bot/client";
import { useNavigation, type NavigationProps } from "./useNavigation";

const native = vi.hoisted(() => ({ listen: vi.fn() }));
vi.mock("react-native", () => ({
  BackHandler: { addEventListener: native.listen },
  Keyboard: { dismiss: vi.fn() },
}));
vi.mock("expo-localization", () => ({ getLocales: () => [] }));

it("returns from a notification to the active chat with a different ticket in the background", () => {
  const client = new OfficeClient({
    host: "studio",
    workspace: "home",
    role: "mobile",
    endpoint: "https://studio.example",
    token: "a".repeat(43),
  });
  let hardwareBack!: () => boolean;
  native.listen.mockImplementation((_: string, back: () => boolean) => {
    hardwareBack = back;

    return { remove: vi.fn() };
  });
  let nav!: ReturnType<typeof useNavigation>;
  let notify!: () => void;
  function Workspace() {
    const [page, setPage] = useState<NavigationProps["page"]>("chats");
    const [notification, setNotification] =
      useState<NavigationProps["notification"]>();
    nav = useNavigation(client, {
      page,
      onNavigate(next) {
        if (next !== "pairing") {
          setPage(next);
        }
      },
      notification,
    });
    notify = () => {
      setNotification({ id: "question", ticket: 8 });
      setPage("tickets");
    };

    return (
      <span>
        {nav.active?.key ?? (typeof page === "string" ? page : page.menuFor)}
      </span>
    );
  }

  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const host = document.createElement("div");
  const root = createRoot(host);
  try {
    act(() => root.render(<Workspace />));
    const location = { id: "blue", kind: "project", name: "Blue" } as const;
    act(() =>
      nav.open({
        tab: "chats",
        chat: {
          thread: "first",
          location,
          agent: { id: "mira", name: "Mira", avatar: 0, jobTitle: "" },
          view: { thread: "first", location, turns: [], more: false },
        },
      }),
    );
    act(() => nav.navigate("tickets"));
    act(() => nav.open({ tab: "tickets", screen: { kind: "details", id: 7 } }));
    act(() => nav.navigate("chats"));
    expect(host.textContent).toBe("chat/first");
    act(() => notify());
    expect(host.textContent).toBe("ticket/8");
    act(() => {
      hardwareBack();
    });
    expect(host.textContent).toBe("chat/first");
    act(() => nav.navigate("tickets"));
    expect(host.textContent).toBe("ticket/7");
  } finally {
    act(() => root.unmount());
    vi.unstubAllGlobals();
  }
});
