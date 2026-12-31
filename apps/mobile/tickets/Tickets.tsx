import { useCallback, useState, type ReactNode } from "react";
import { Text, View } from "react-native";
import { randomUUID } from "expo-crypto";
import { pendingCommand, type OfficeClient } from "@office-bot/client";
import type { Action, Summary, Ticket } from "@office-bot/shared";
import { useLive, type Live } from "../data";
import { explain } from "../strings";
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
  initialTicket?: number;
}

// Pin the revision that was opened for editing, even if a newer one arrives.
type Screen =
  | { kind: "list" }
  | { kind: "details"; id: number }
  | { kind: "edit"; original?: Ticket };

function selectedTicket(screen: Screen) {
  if (screen.kind === "edit") {
    return screen.original?.id;
  }

  return screen.kind === "details" ? screen.id : undefined;
}

export function Tickets({
  client,
  live,
  summary,
  initialTicket,
}: TicketsProps) {
  const [screen, setScreen] = useState<Screen>(
    initialTicket ? { kind: "details", id: initialTicket } : { kind: "list" },
  );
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

  function back() {
    setScreen({ kind: "list" });
    setFailure("");
    submission.clear();
  }

  async function save(action: Action) {
    if (busy) {
      return;
    }
    setSending(true);
    try {
      await client.change(submission.idFor(action), action);
      back();
    } catch (error) {
      setFailure(explain(error));
    } finally {
      setSending(false);
      live.refresh();
    }
  }

  const onSave = (action: Action) => void save(action);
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
          onNew={() => setScreen({ kind: "edit" })}
          onOpen={(id) => setScreen({ kind: "details", id })}
        />
      );
      break;
    case "edit":
      content = (
        <TicketEditor
          ticket={screen.original}
          statuses={board?.statuses ?? []}
          agents={summary.agents}
          onBack={back}
          busy={busy || !board}
          onSave={onSave}
        />
      );
      break;
    case "details": {
      const ticket = board?.tickets.find((item) => item.id === screen.id);
      content = ticket ? (
        <TicketDetails
          key={[ticket.id, ticket.version, ticket.position].join("-")}
          ticket={ticket}
          status={ticketStatus(ticket, board)}
          agents={summary.agents}
          busy={busy}
          onSave={onSave}
          onBack={back}
          onEdit={() => setScreen({ kind: "edit", original: ticket })}
        />
      ) : (
        <Header title={"TASK-" + screen.id} back={back} />
      );
    }
  }

  return (
    <View style={shared.flex}>
      {!!(failure || error) && (
        <Text style={shared.error}>{failure || error}</Text>
      )}
      {content}
    </View>
  );
}
