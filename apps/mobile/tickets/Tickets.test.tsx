// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { OfficeClient } from "@office-bot/client";
import { board, summary } from "@office-bot/shared";
import type { Live } from "../data";
import { Tickets } from "./Tickets";

vi.mock("expo-crypto", () => ({ randomUUID: () => "command" }));
vi.mock("expo-localization", () => ({ getLocales: () => [] }));
vi.mock("@expo/vector-icons/Feather", () => ({ default: () => null }));
vi.mock("../ui/Avatar", () => ({ Avatar: () => null }));
vi.mock("react-native", () => ({
  View: "div",
  Text: ({ children }: { children: ReactNode }) => <span>{children}</span>,
  ScrollView: ({ children }: { children: ReactNode }) => (
    <section>{children}</section>
  ),
  StyleSheet: { create: (styles: unknown) => styles },
}));

interface InputProps {
  value: string;
  onChangeText: (text: string) => void;
}

vi.mock("../ui/Controls", () => ({
  Header: () => null,
  Button: ({ onPress }: { onPress: () => void }) => (
    <button type="button" onClick={onPress}>
      Send
    </button>
  ),
  Field: ({ value, onChangeText }: InputProps) => (
    <input
      value={value}
      onInput={(event) => onChangeText(event.currentTarget.value)}
    />
  ),
}));

it("keeps the scrolled discussion and unsent text across a remote comment and clears only a confirmed send", async () => {
  const client = new OfficeClient({
    host: "studio",
    workspace: "home",
    role: "mobile",
    endpoint: "https://studio.example",
    token: "a".repeat(43),
  });
  const activity = [{ text: "First", at: 1 }];
  vi.spyOn(client, "tickets").mockImplementation(() =>
    Promise.resolve(
      board.parse({
        statuses: [],
        tickets: [
          {
            id: 7,
            title: "Design",
            description: "",
            agentId: null,
            status: "done",
            version: 1,
            position: activity.length,
            editable: false,
            activity,
          },
        ],
      }),
    ),
  );
  const sent = Promise.withResolvers<void>();
  const change = vi.spyOn(client, "change").mockReturnValue(sent.promise);
  const office = summary.parse({
    office: { name: "Studio", id: "home" },
    agents: [],
    threads: [],
    waiting: 0,
  });
  let update!: Live["refresh"];
  const live: Live = {
    status: "online",
    probe: 0,
    refresh: vi.fn(),
    subscribe(listener) {
      update = listener;

      return vi.fn();
    },
  };
  const host = document.createElement("div");
  const root = createRoot(host);
  const onBack = vi.fn();
  function render(visible: boolean) {
    root.render(
      <Tickets
        client={client}
        live={live}
        summary={office}
        visible={visible}
        screen={{ kind: "details", id: 7 }}
        onOpen={vi.fn()}
        onBack={onBack}
        onChat={vi.fn()}
      />,
    );
  }
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  try {
    await act(() => Promise.resolve(render(true)));
    const input = host.querySelector("input")!;
    act(() => {
      input.value = "Draft";
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    host.querySelector("section")!.scrollTop = 320;
    act(() => render(false));
    activity.push({ text: "From desktop", at: 2 });
    await act(() =>
      Promise.resolve(update({ workspace: "home", topics: ["board"] })),
    );
    act(() => render(true));
    expect(host.textContent).toContain("From desktop");
    expect(host.querySelector("input")?.value).toBe("Draft");
    expect(host.querySelector("section")?.scrollTop).toBe(320);
    act(() => host.querySelector("button")!.click());
    expect(change).toHaveBeenCalledWith("command", {
      type: "comment",
      text: "Draft",
      current: { id: 7, version: 1 },
      position: 2,
    });
    act(() => render(false));
    expect(host.querySelector("input")?.value).toBe("Draft");
    await act(async () => {
      sent.resolve();
      await sent.promise;
    });
    expect(onBack).not.toHaveBeenCalled();
    act(() => render(true));
    expect(host.querySelector("input")?.value).toBe("");
  } finally {
    act(() => root.unmount());
    vi.unstubAllGlobals();
  }
});
