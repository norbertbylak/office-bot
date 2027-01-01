import { revisionOf } from "../../../src/shared/work/revision";
import { useCallback, useState, type ReactNode } from "react";
import { Text, View } from "react-native";
import { useSubmission } from "./useSubmission";
import type { Drafts } from "../drafts";
import { type OfficeClient } from "@office-bot/client";
import type { Summary, Ticket } from "@office-bot/shared";
import { useLive, type Live } from "../data";
import { t } from "../strings";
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
  officeReady: boolean;
  initialTicket?: number;
  drafts: Drafts;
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
  officeReady,
  initialTicket,
  drafts,
}: TicketsProps) {
  const [screen, setScreen] = useState<Screen>(
    initialTicket ? { kind: "details", id: initialTicket } : { kind: "list" },
  );
  const [offset, setOffset] = useState(0);
  const [filter, setFilter] = useState("");
  const selected = selectedTicket(screen);
  const load = useCallback(async () => {
    const page = await client.tickets(offset, selected);
    drafts.cacheBoard(offset, selected, page);

    return page;
  }, [client, drafts, offset, selected]);
  const { data, error, ready } = useLive(load, live, "board");
  const board = data ?? drafts.cachedBoard(offset, selected);
  function back() {
    setScreen({ kind: "list" });
  }
  const {
    notice,
    busy,
    submit: onSave,
  } = useSubmission(
    client,
    live,
    drafts,
    ready && officeReady,
    summary.deviceId,
    back,
  );
  let content: ReactNode;
  switch (screen.kind) {
    case "list":
      content = (
        <TicketList
          board={board}
          busy={busy}
          onQueue={(tickets) =>
            onSave({ type: "queue", tickets: tickets.map(revisionOf) })
          }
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
          goals={board?.goals ?? []}
          drafts={drafts}
          statuses={board?.statuses ?? []}
          agents={summary.agents}
          onBack={() =>
            setScreen(
              screen.original
                ? { kind: "details", id: screen.original.id }
                : { kind: "list" },
            )
          }
          busy={busy || !board}
          onSave={onSave}
        />
      );
      break;
    case "details": {
      const ticket = board?.tickets.find((item) => item.id === screen.id);
      content = ticket ? (
        <TicketDetails
          key={ticket.id}
          drafts={drafts}
          client={client}
          office={summary.office.name}
          ticket={ticket}
          status={ticketStatus(ticket, board)}
          agents={summary.agents}
          busy={busy}
          onSave={onSave}
          onBack={back}
          onEdit={() => setScreen({ kind: "edit", original: ticket })}
        />
      ) : (
        <>
          <Header title={"TASK-" + screen.id} back={back} />
          {ready && <Text style={shared.error}>{t.unavailable}</Text>}
        </>
      );
    }
  }

  return (
    <View style={shared.flex}>
      {notice}
      {!!error && (
        <Text onPress={() => live.refresh()} style={shared.error}>
          {error} · {t.retry}
        </Text>
      )}
      {content}
    </View>
  );
}
