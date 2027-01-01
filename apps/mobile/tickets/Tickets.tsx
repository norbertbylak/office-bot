import { useCallback, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { randomUUID } from "expo-crypto";
import { pendingCommand, type OfficeClient } from "@office-bot/client";
import {
  RemoteError,
  type Action,
  type Board,
  type Summary,
  type Ticket,
} from "@office-bot/shared";
import { useLive, type Live } from "../data";
import { explain, t } from "../strings";
import { Button, Header } from "../ui/Controls";
import { colors, shared } from "../ui/theme";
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

type Screen =
  | { kind: "details"; id: number }
  | { kind: "edit"; original?: Ticket; statuses: Board["statuses"] };

interface SelectionProps extends TicketsProps {
  screen: Screen;
  onBack: () => void;
  onEdit: (screen: Screen) => void;
}

function Selection({
  client,
  live,
  summary,
  screen,
  onBack,
  onEdit,
}: SelectionProps) {
  const [failure, setFailure] = useState("");
  const [sending, setSending] = useState(false);
  const [pending, setPending] = useState<Action>();
  const [submission] = useState(() => pendingCommand(randomUUID));
  const selected = screen.kind === "details" ? screen.id : screen.original?.id;
  const load = useCallback(
    async () => (selected ? client.tickets(0, selected) : undefined),
    [client, selected],
  );
  const { data: board, error } = useLive(load, live, "board");
  const ticket = board?.tickets[0];
  const busy = sending || live.status !== "online";
  const stale =
    screen.kind === "edit" &&
    screen.original &&
    board &&
    screen.original.version !== ticket?.version;

  async function save(action: Action) {
    if (busy) {
      return;
    }
    setSending(true);
    setFailure("");
    try {
      await client.change(submission.idFor(action), action);
      onBack();
    } catch (error) {
      // The response can disappear after commit. Keep the exact command, including
      // its files, even if a board event has already replaced the answer form.
      const lost = error instanceof RemoteError && error.reason === "offline";
      setPending(lost ? action : undefined);
      setFailure(lost ? t.uncertain : explain(error));
    } finally {
      setSending(false);
      live.refresh();
    }
  }

  function back() {
    if (!sending && !pending) {
      onBack();
    }
  }

  const onSave = (action: Action) => void save(action);

  return (
    <View style={shared.flex}>
      {sending && (
        <View style={styles.sending}>
          <ActivityIndicator color={colors.mint} />
          <Text style={shared.text}>{t.sending}</Text>
        </View>
      )}
      {!!(failure || error || stale) && (
        <Text style={shared.error}>{failure || error || t.conflict}</Text>
      )}
      {pending && !sending ? (
        <View style={shared.wrap}>
          <Button
            title={t.retry}
            disabled={busy}
            onPress={() => onSave(pending)}
          />
          <Button
            title={t.cancel}
            onPress={() => {
              setPending(undefined);
              setFailure("");
            }}
          />
        </View>
      ) : (
        error && <Button title={t.retry} onPress={() => live.refresh()} />
      )}
      <View
        style={shared.flex}
        pointerEvents={sending || pending ? "none" : "auto"}
      >
        {screen.kind === "edit" && (
          <TicketEditor
            ticket={screen.original}
            statuses={screen.statuses}
            agents={summary.agents}
            onBack={back}
            busy={busy || !!pending || !!stale}
            onSave={onSave}
          />
        )}
        {screen.kind === "details" && ticket && board && (
          <TicketDetails
            client={client}
            ticket={ticket}
            status={ticketStatus(ticket, board)}
            agents={summary.agents}
            busy={busy || !!pending || !!error}
            onSave={onSave}
            onBack={back}
            onEdit={() => {
              setFailure("");
              onEdit({
                kind: "edit",
                original: ticket,
                statuses: board.statuses,
              });
            }}
          />
        )}
        {screen.kind === "details" && !ticket && (
          <>
            <Header title={"TASK-" + screen.id} back={back} />
            {board ? (
              <Text style={shared.error}>{t.unavailable}</Text>
            ) : (
              !error && <ActivityIndicator color={colors.mint} />
            )}
          </>
        )}
      </View>
    </View>
  );
}

export function Tickets({
  client,
  live,
  summary,
  initialTicket,
}: TicketsProps) {
  const [screen, setScreen] = useState<Screen | undefined>(
    initialTicket ? { kind: "details", id: initialTicket } : undefined,
  );

  return (
    <View style={shared.flex}>
      <View
        style={screen ? styles.behind : shared.flex}
        pointerEvents={screen ? "none" : "auto"}
        accessibilityElementsHidden={!!screen}
        importantForAccessibility={screen ? "no-hide-descendants" : "auto"}
      >
        <TicketList
          client={client}
          live={live}
          agents={summary.agents}
          onNew={(statuses) => setScreen({ kind: "edit", statuses })}
          onOpen={(id) => setScreen({ kind: "details", id })}
        />
      </View>
      {screen && (
        <Selection
          client={client}
          live={live}
          summary={summary}
          screen={screen}
          onBack={() => setScreen(undefined)}
          onEdit={setScreen}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  behind: { ...StyleSheet.absoluteFill, opacity: 0 },
  sending: { ...shared.row, ...shared.center, padding: 8 },
});
