// @vitest-environment happy-dom
import { Drafts } from "../drafts";
import { act, useState, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { OfficeClient } from "@office-bot/client";
import { RemoteError, type Action } from "@office-bot/shared";
import type { Page } from "./OfficeNavigation";
import { Office } from "./Office";

interface ViewProps {
  children: ReactNode;
  style?: { display?: string };
}

vi.mock("expo-secure-store", () => ({
  setItemAsync: async () => {},
  deleteItemAsync: async () => {},
}));
vi.mock("../tickets/TicketFiles", () => ({
  TicketFiles: () => null,
  Uploads: () => null,
}));
vi.mock("expo-clipboard", () => ({}));
vi.mock("../management/OfficeTools", () => ({ OfficeTools: () => null }));
vi.mock("../chats/ChatThread", () => ({ ChatThread: () => null }));
vi.mock("../ui/confirm", () => ({
  confirm: (_title: string, _msg: string, run: () => void) => run(),
}));
vi.mock("react-native", () => ({
  Keyboard: { dismiss: vi.fn() },
  BackHandler: { addEventListener: () => ({ remove: vi.fn() }) },
  Platform: { OS: "android" },
  StyleSheet: { create: Object },
  View: ({ children, style }: ViewProps) => (
    <div hidden={style?.display === "none"}>{children}</div>
  ),
  Text: "span",
  ActivityIndicator: () => null,
}));
vi.mock("expo-crypto", () => ({ randomUUID: () => crypto.randomUUID() }));
vi.mock("expo-localization", () => ({ getLocales: () => [] }));
vi.mock("../lan", () => ({ pinned: undefined }));
vi.mock("../data", () => ({
  useConnection: () => ({ status: "online", refresh: vi.fn() }),
  useLive: (_load: unknown, _live: unknown, topic: string) => ({
    ready: true,
    data:
      topic === "summary"
        ? { office: { name: "Studio" }, agents: [{}] }
        : { tickets: [{ id: 7 }], statuses: [] },
  }),
}));
vi.mock("../chats/Chats", () => ({ Chats: () => null }));
vi.mock("../tickets/TicketEditor", () => ({ TicketEditor: () => null }));
vi.mock("../tickets/TicketList", () => ({ TicketList: () => null }));
vi.mock("../tickets/TicketFields", () => ({ ticketStatus: () => "" }));

interface PressProps {
  title: string;
  onPress: () => void;
}

function Press({ title, onPress }: PressProps) {
  return (
    <button type="button" onClick={onPress}>
      {title}
    </button>
  );
}

vi.mock("../ui/Controls", async () => ({
  DetailContext: (await import("react")).createContext(null),
  Button: (props: PressProps) => <Press {...props} />,
}));
vi.mock("./OfficeNavigation", () => ({
  OfficeHeader: ({ onPress }: PressProps) => (
    <Press title="Offices" onPress={onPress} />
  ),
  OfficeTabs: () => null,
}));
vi.mock("./OfficeMenu", () => ({
  OfficeMenu: ({ onBack }: { onBack: () => void }) => (
    <Press title="Back" onPress={onBack} />
  ),
}));
vi.mock("../tickets/TicketDetails", async () => {
  const { useContext } = await import("react");
  const { DetailContext } = await import("../ui/Controls");

  return {
    TicketDetails: ({ onSave }: { onSave: (action: Action) => void }) => (
      <>
        <Press title="Offices" onPress={useContext(DetailContext)!.openMenu} />
        <Press
          title="Send"
          onPress={() =>
            onSave({
              type: "answerTicket",
              current: { id: 7, version: 2 },
              question: 1,
              reply: { choice: null, comment: "" },
              files: [{ name: "brief.txt", data: "YQ==" }],
            })
          }
        />
      </>
    ),
  };
});

const active = {
  grant: {
    host: "studio",
    workspace: "home",
    endpoint: "https://studio.example",
    role: "mobile" as const,
    token: "",
  },
  name: "Studio",
  drafts: new Drafts("studio"),
};

function Workspace() {
  const [page, setPage] = useState<Page>("tickets");
  if (page === "pairing") {
    return null;
  }

  return (
    <Office
      active={active}
      offices={[active]}
      onChoose={vi.fn()}
      onForget={vi.fn()}
      notification={{ id: "request", ticket: 7 }}
      page={page}
      onNavigate={setPage}
    />
  );
}

it("retries the same file-only reply after returning from the office menu", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const received = vi
    .spyOn(OfficeClient.prototype, "received")
    .mockResolvedValue(false);
  const change = vi
    .spyOn(OfficeClient.prototype, "change")
    .mockRejectedValueOnce(new RemoteError("offline"))
    .mockResolvedValueOnce(undefined);
  const host = document.createElement("div");
  const root = createRoot(host);
  async function press(title: string) {
    const button = Array.from(host.querySelectorAll("button")).find(
      (item) => item.textContent === title && !item.closest("[hidden]"),
    );
    expect(button, title).toBeDefined();
    await act(async () => {
      button!.click();
      await Promise.resolve();
    });
  }
  try {
    act(() => root.render(<Workspace />));
    await press("Send");
    await press("Offices");
    await press("Back");
    await press("Try again");
    expect(change).toHaveBeenCalledTimes(2);
    expect(change.mock.calls[1]).toEqual(change.mock.calls[0]);
  } finally {
    act(() => root.unmount());
    change.mockRestore();
    received.mockRestore();
    vi.unstubAllGlobals();
  }
});
