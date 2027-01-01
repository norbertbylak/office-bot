import {
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Text, View } from "react-native";
import { randomUUID } from "expo-crypto";
import { pendingCommand, type OfficeClient } from "@office-bot/client";
import type { Action, Summary } from "@office-bot/shared";
import { useLive, type Live } from "../data";
import type { ChatTarget, TicketScreen } from "../offices/routes";
import { explain, t } from "../strings";
import { Header } from "../ui/Controls";
import { shared } from "../ui/theme";
import { TicketDetails } from "./TicketDetails";
import { TicketEditor } from "./TicketEditor";
import { ticketStatus } from "./TicketFields";
import { TicketList } from "./TicketList";

interface TicketsProps {
  client: OfficeClient;
  live: Live;
  summary: Summary;
  visible?: boolean;
  screen: TicketScreen;
  onOpen: (screen: Exclude<TicketScreen, { kind: "list" }>) => void;
  onBack: () => void;
  onChat: (target: ChatTarget) => void;
}

function selectedTicket(screen: TicketScreen) {
  if (screen.kind === "edit") {
    return screen.original?.id;
  }

  return screen.kind === "details" ? screen.id : undefined;
}

export function Tickets({
  client,
  live,
  summary,
  screen,
  visible,
  onOpen,
  onBack,
  onChat,
}: TicketsProps) {
  const [offset, setOffset] = useState(0);
  const [filter, setFilter] = useState("");
  const [failure, setFailure] = useState("");
  const [sending, setSending] = useState(false);
  const [submission] = useState(() => pendingCommand(randomUUID));
  const selected = selectedTicket(screen);
  const load = useCallback(
    () => client.tickets(offset, selected),
    [client, offset, selected],
  );
  const { data: board, error } = useLive(load, live, "board");
  const busy = sending || live.status !== "online";

  // An acknowledgement may arrive after Back or a switch to another section.
  const currentBack = useRef<(() => void) | undefined>(undefined);
  useLayoutEffect(() => {
    currentBack.current = visible ? onBack : undefined;

    return () => {
      currentBack.current = undefined;
    };
  }, [visible, onBack]);

  async function save(action: Action, onAccepted?: () => void) {
    if (busy) {
      return;
    }
    setSending(true);
    try {
      await client.change(submission.idFor(action), action);
      submission.clear();
      onAccepted?.();
      currentBack.current?.();
    } catch (error) {
      setFailure(explain(error));
    } finally {
      setSending(false);
      live.refresh();
    }
  }

  const onSave = (action: Action, onAccepted?: () => void) =>
    void save(action, onAccepted);
  let content: ReactNode;
  switch (screen.kind) {
    case "list":
      content = (
        <TicketList
          board={board}
          agents={summary.agents}
          offset={offset}
          filter={filter}
          onFilter={setFilter}
          onPage={setOffset}
          onNew={() => onOpen({ kind: "edit" })}
          onOpen={(id) => onOpen({ kind: "details", id })}
        />
      );
      break;
    case "edit":
      content = (
        <TicketEditor
          ticket={screen.original}
          statuses={board?.statuses ?? []}
          agents={summary.agents}
          onBack={onBack}
          busy={busy || !board}
          onSave={onSave}
        />
      );
      break;
    case "details": {
      const ticket = board?.tickets.find((item) => item.id === screen.id);
      content = ticket ? (
        <TicketDetails
          key={[ticket.id, ticket.version].join("-")}
          ticket={ticket}
          status={ticketStatus(ticket, board)}
          agents={summary.agents}
          busy={busy}
          onSave={onSave}
          onBack={onBack}
          onChat={onChat}
          onEdit={() => onOpen({ kind: "edit", original: ticket })}
        />
      ) : (
        <>
          <Header title={"TASK-" + screen.id} back={onBack} />
          {board && <Text style={shared.error}>{t.missingTicket}</Text>}
        </>
      );
    }
  }

  return (
    <View style={shared.flex}>
      {!!(failure || error) && (
        <Text style={shared.error} onPress={() => live.refresh()}>
          {failure || error}
          {!failure && " · " + t.retry}
        </Text>
      )}
      {content}
    </View>
  );
}
