// @vitest-environment happy-dom
import { act, useState, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import type { Session } from "@office-bot/shared";
import { Drafts } from "../drafts";
import { t } from "../strings";
import { Markdown } from "../ui/Markdown";
import { Office } from "./Office";
import type { Page } from "./OfficeNavigation";

const remote = vi.hoisted(() => ({
  summary: vi.fn(),
  chat: vi.fn(),
  tickets: vi.fn(),
  send: vi.fn(),
  subscribe: vi.fn(),
  listen: vi.fn().mockImplementation(() => ({ remove: vi.fn() })),
}));
vi.mock("react-native-safe-area-context", () => ({ SafeAreaView: "div" }));
vi.mock("expo-clipboard", () => ({}));
vi.mock("@office-bot/client", async (original) => ({
  ...(await original<typeof import("@office-bot/client")>()),
  OfficeClient: class {
    constructor() {
      return remote;
    }
  },
}));
vi.mock("../lan", () => ({ pinned: {} }));
vi.mock("./OfficeMenu", () => ({ OfficeMenu: () => null }));
vi.mock("../management/OfficeTools", () => ({ OfficeTools: () => null }));
vi.mock("../tickets/TicketEditor", () => ({ TicketEditor: () => null }));
vi.mock("../tickets/TicketDetails", () => ({ TicketDetails: () => null }));
vi.mock("../tickets/Uploads", () => ({ Uploads: () => null }));
vi.mock("../ui/Avatar", () => ({ Avatar: () => null }));
vi.mock("@expo/vector-icons/Feather", () => ({ default: () => null }));
vi.mock("expo-localization", () => ({ getLocales: () => [] }));
vi.mock("expo-crypto", () => ({ randomUUID: () => "edited" }));
vi.mock("expo-secure-store", () => ({
  getItemAsync: () =>
    Promise.resolve(
      JSON.stringify({
        "chat:one": { text: "First note", id: "one", locationId: "home" },
        "chat:two": { text: "Second note", id: "two", locationId: "other" },
        "reply:1:comment": { comment: "Not sent", choice: null },
      }),
    ),
  setItemAsync: vi.fn(),
  WHEN_UNLOCKED_THIS_DEVICE_ONLY: 1,
}));

interface PressProps {
  children: ReactNode;
  onPress: () => void;
  disabled?: boolean;
  accessibilityLabel?: string;
  accessibilityState?: { selected?: boolean };
}

interface InputProps {
  value: string;
  onChangeText: (value: string) => void;
}

interface ListProps {
  data: { id: string }[];
  renderItem: (row: { item: { id: string } }) => ReactNode;
}

vi.mock("react-native", () => ({
  Keyboard: { dismiss: vi.fn() },
  PanResponder: { create: () => ({ panHandlers: {} }) },
  BackHandler: { addEventListener: () => ({ remove: vi.fn() }) },
  Platform: { OS: "ios" },
  Modal: () => null,
  StyleSheet: { create: (styles: unknown) => styles },
  AppState: { addEventListener: remote.listen },
  View: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  Text: ({ children, onPress }: PressProps) =>
    onPress ? (
      <button type="button" onClick={onPress}>
        {children}
      </button>
    ) : (
      <span>{children}</span>
    ),
  ScrollView: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  ActivityIndicator: () => null,
  Pressable: ({
    children,
    onPress,
    disabled,
    accessibilityLabel,
    accessibilityState,
  }: PressProps) => (
    <button
      type="button"
      aria-label={accessibilityLabel}
      aria-selected={accessibilityState?.selected}
      disabled={disabled}
      onClick={onPress}
    >
      {children}
    </button>
  ),
  FlatList: ({ data, renderItem }: ListProps) =>
    data.map((item) => <div key={item.id}>{renderItem({ item })}</div>),
  TextInput: ({ value, onChangeText }: InputProps) => (
    <textarea
      value={value}
      onInput={(e) => onChangeText(e.currentTarget.value)}
      readOnly
    />
  ),
}));

it("edits a restored draft before the first summary and waits for both the office and project before sending", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const drafts = await new Drafts("office").restore();
  const active = { drafts, grant: {} as Session, name: "Team" };
  const host = document.createElement("div");
  const root = createRoot(host);
  const summary = Promise.withResolvers<unknown>();
  const conversation = Promise.withResolvers<unknown>();
  remote.summary.mockReturnValue(summary.promise);
  remote.tickets.mockResolvedValue({ tickets: [], statuses: [] });
  remote.chat.mockReturnValue(conversation.promise);
  let connect!: () => void;
  remote.subscribe.mockImplementation(
    (refresh: () => void, state: (status: string) => void) => {
      state("offline");
      connect = () => {
        state("online");
        refresh();
      };

      return vi.fn();
    },
  );
  const button = (label: string) =>
    host.querySelector<HTMLButtonElement>(`[aria-label="${label}"]`)!;
  try {
    act(() =>
      root.render(
        <Office
          active={active}
          offices={[active]}
          onChoose={vi.fn()}
          onForget={vi.fn()}
          page={undefined}
          onNavigate={vi.fn()}
        />,
      ),
    );
    expect(host.textContent).toContain("First note");
    expect(
      Array.from(host.querySelectorAll("textarea")).map((node) => node.value),
    ).toContain("Not sent");
    const row = Array.from(host.querySelectorAll("button")).find((node) =>
      node.textContent.includes("Second note"),
    );
    act(() => row!.click());
    const input = host.querySelector("textarea")!;
    expect(input.value).toBe("Second note");
    act(() => {
      input.value = "Edited offline";
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(drafts.get("chat:two")?.text).toBe("Edited offline");
    expect(drafts.get("chat:one")?.text).toBe("First note");
    act(connect);
    expect(button(t.send).disabled).toBe(true);
    expect(remote.chat).not.toHaveBeenCalled();
    await act(async () => {
      summary.resolve({
        office: { name: "Team" },
        agents: [{ id: "mira", name: "Mira" }],
        threads: [],
        draftThreads: [{ id: "two", agentId: "mira" }],
      });
      await summary.promise;
    });
    expect(remote.chat).toHaveBeenCalledWith("mira", "two");
    expect(button(t.send).disabled).toBe(true);
    await act(async () => {
      conversation.resolve({
        turns: [],
        location: { kind: "project", name: "Studio", id: "new" },
      });
      await conversation.promise;
    });
    expect(button(t.send).disabled).toBe(true);
    act(() => button(t.useLocation).click());
    expect(button(t.send).disabled).toBe(false);
    expect(remote.send).not.toHaveBeenCalled();
  } finally {
    act(() => root.unmount());
    vi.unstubAllGlobals();
  }
});

function onlineOffice(management = false) {
  const active = {
    drafts: new Drafts("studio"),
    grant: {} as Session,
    name: "Studio",
  };
  remote.summary.mockResolvedValue({
    office: { name: active.name },
    agents: [{ id: "mira", name: "Mira" }],
    management,
    threads: [],
  });
  remote.subscribe.mockImplementation(
    (refresh: () => void, state: (status: string) => void) => {
      state("online");
      refresh();

      return vi.fn();
    },
  );

  return active;
}

it("does not redirect a ticket notification when a late board response is empty", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const active = onlineOffice();
  const board = Promise.withResolvers<unknown>();
  remote.tickets
    .mockReset()
    .mockImplementation((_offset, id) =>
      id ? Promise.resolve({ tickets: [], statuses: [] }) : board.promise,
    );
  const props = {
    active,
    offices: [active],
    onChoose: vi.fn(),
    onForget: vi.fn(),
    onNavigate: vi.fn(),
  };
  const host = document.createElement("div");
  const root = createRoot(host);
  try {
    await act(async () => {
      root.render(<Office {...props} page={undefined} />);
      await Promise.resolve();
    });
    expect(remote.tickets).toHaveBeenCalled();
    act(() =>
      root.render(
        <Office
          {...props}
          page="tickets"
          notification={{ id: "alert", ticket: 7 }}
        />,
      ),
    );
    await act(async () => {
      board.resolve({ tickets: [], statuses: [] });
      await board.promise;
    });
    expect(remote.tickets).toHaveBeenCalledWith(0, 7);
    expect(host.textContent).toContain("TASK-7");
    expect(props.onNavigate).not.toHaveBeenCalled();
  } finally {
    act(() => root.unmount());
    vi.unstubAllGlobals();
  }
});

it.each([
  { status: undefined, expected: t.chats },
  { status: "backlog", expected: t.tickets },
  { status: "done", expected: t.tickets },
])(
  "starts on $expected for a board with $status and preserves the user's tab on resume",
  async ({ status, expected }) => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    const active = onlineOffice();
    let changeState!: (state: string) => void;
    remote.listen.mockImplementation(
      (_event: string, listener: typeof changeState) => {
        changeState = listener;

        return { remove: vi.fn() };
      },
    );
    remote.tickets.mockImplementation(
      (_offset, _id, _search, _decisions, { done }) =>
        Promise.resolve({
          tickets:
            status && done === (status === "done")
              ? [
                  {
                    id: 1,
                    title: "Review release notes",
                    version: 1,
                    status,
                    agentId: null,
                  },
                ]
              : [],
          statuses: [],
          counts: {
            completed: status === "done" ? 1 : 0,
            open: status === "backlog" ? 1 : 0,
            groups: {},
          },
        }),
    );
    function Workspace() {
      const [page, setPage] = useState<Page>();

      return (
        <Office
          active={active}
          offices={[active]}
          onChoose={vi.fn()}
          onForget={vi.fn()}
          page={page === "pairing" ? undefined : page}
          onNavigate={setPage}
        />
      );
    }
    const host = document.createElement("div");
    const root = createRoot(host);
    const tab = (label: string) =>
      host.querySelector<HTMLButtonElement>(`[aria-label="${label}"]`)!;
    try {
      await act(async () => {
        root.render(<Workspace />);
        await Promise.resolve();
      });
      expect(tab(expected).getAttribute("aria-selected")).toBe("true");
      if (status) {
        expect(host.textContent).toContain("Review release notes");
      }
      const other = expected === t.chats ? t.tickets : t.chats;
      act(() => tab(other).click());
      act(() => changeState("background"));
      await act(async () => {
        changeState("active");
        await Promise.resolve();
      });
      expect(tab(other).getAttribute("aria-selected")).toBe("true");
    } finally {
      act(() => root.unmount());
      vi.unstubAllGlobals();
    }
  },
);

it.each([true, false])(
  "loads a mixed backlog on startup and only offers authorized batch starts (management %s)",
  async (management) => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    const active = onlineOffice(management);
    const board = Promise.withResolvers<unknown>();
    remote.tickets.mockReturnValue(board.promise);
    const page = {
      statuses: [],
      tickets: ["mira", null, "me", "mira"].map((agentId, id) => ({
        id: id + 1,
        version: 1,
        title: "Work " + id,
        agentId,
        status: "backlog",
        operation: agentId === "mira" ? "queue" : undefined,
      })),
    };
    const host = document.createElement("div");
    const root = createRoot(host);
    try {
      act(() =>
        root.render(
          <Office
            active={active}
            offices={[active]}
            onChoose={vi.fn()}
            onForget={vi.fn()}
            page="tickets"
            onNavigate={vi.fn()}
          />,
        ),
      );
      await act(async () => {
        board.resolve(page);
        await board.promise;
      });
      const buttons = Array.from(
        host.querySelectorAll("button"),
        (item) => item.getAttribute("aria-label") ?? "",
      );
      expect(buttons.filter((label) => label.startsWith("TASK-"))).toHaveLength(
        4,
      );
      expect(
        buttons.filter((label) => label.startsWith(t.start + " · ")),
      ).toEqual(management ? [t.start + " · 2"] : []);
      expect(
        buttons.filter((label) => label.startsWith(t.start + " TASK-")),
      ).toEqual([t.start + " TASK-1", t.start + " TASK-4"]);
      const section = Array.from(host.querySelectorAll("button")).find((item) =>
        item.textContent?.includes("Backlog"),
      );
      expect(section).toBeDefined();
      act(() => section!.click());
      expect(host.textContent).not.toContain("Work 0");
      act(() => section!.click());
      expect(host.textContent).toContain("Work 0");
    } finally {
      act(() => root.unmount());
      vi.unstubAllGlobals();
    }
  },
);

it("opens a ticket from a formatted table cell without linking inline code or overriding web links", () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const host = document.createElement("div");
  const root = createRoot(host);
  const open = vi.fn();
  const text = [
    "| Work | Notes |",
    "| --- | --- |",
    "| **TASK-7** | `TASK-8` and [TASK-9](https://example.org) |",
  ].join("\n");
  try {
    act(() => root.render(<Markdown text={text} onTicket={open} />));
    const links = Array.from(host.querySelectorAll("button"));
    expect(links.map((item) => item.textContent)).toEqual(["TASK-7", "TASK-9"]);
    act(() => links[0]?.click());
    expect(open).toHaveBeenCalledExactlyOnceWith(7);
  } finally {
    act(() => root.unmount());
    vi.unstubAllGlobals();
  }
});
