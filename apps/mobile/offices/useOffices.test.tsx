// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { useOffices } from "./useOffices";

const native = vi.hoisted(() => ({
  restore: vi.fn<() => Promise<string>>(),
  initial: vi.fn(),
  listen: vi.fn(),
  clear: vi.fn(),
}));

vi.mock("../lan", () => ({ pinned: vi.fn() }));
vi.mock("react-native", () => ({ Alert: {}, Platform: { OS: "ios" } }));
vi.mock("expo-localization", () => ({ getLocales: () => [] }));
vi.mock("expo-secure-store", () => ({
  getItemAsync: (key: string) =>
    key.startsWith("office.drafts.") ? Promise.resolve(null) : native.restore(),
}));
vi.mock("expo-notifications", () => ({
  getLastNotificationResponse: native.initial,
  clearLastNotificationResponse: native.clear,
  addNotificationResponseReceivedListener: native.listen,
}));

function response(host: string, ticket: number) {
  const data = { host, workspace: "home", ticket };
  const request = { identifier: String(ticket), content: { data } };

  return { notification: { request } };
}

function CurrentTicket() {
  const { active, page, notification } = useOffices();

  const screen = typeof page === "string" ? page : "offices";

  return <span>{[active?.name, screen, notification?.ticket].join("/")}</span>;
}

it("routes a ticket to its saved host at launch and ignores notifications from unknown hosts", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const offices = ["first", "second"].map((host) => ({
    name: host,
    grant: {
      host,
      endpoint: "https://" + host + ".example",
      workspace: "home",
      role: "mobile",
      token: "a".repeat(43),
    },
  }));
  const saved = Promise.withResolvers<string>();
  native.restore.mockReturnValue(saved.promise);
  native.initial.mockReturnValueOnce(response("second", 7));

  let notify!: (value: ReturnType<typeof response>) => void;
  const remove = vi.fn();
  native.listen.mockImplementation((listener: typeof notify) => {
    notify = listener;

    return { remove };
  });

  const host = document.createElement("div");
  const root = createRoot(host);
  try {
    act(() => root.render(<CurrentTicket />));
    expect(native.clear).not.toHaveBeenCalled();
    await act(async () => {
      saved.resolve(JSON.stringify(offices));
      await saved.promise;
    });
    expect(host.textContent).toBe("second/tickets/7");
    act(() => notify(response("unknown", 8)));
    expect(host.textContent).toBe("second/tickets/7");
    act(() => notify(response("first", 9)));
    expect(host.textContent).toBe("first/tickets/9");
  } finally {
    act(() => root.unmount());
    vi.unstubAllGlobals();
  }
  expect(remove).toHaveBeenCalledOnce();
});
