import type { ChatTarget, TicketScreen as Screen } from "../offices/routes";
import { useLayoutEffect, useRef, useCallback, type ReactNode } from "react";
import { Keyboard, Text, View } from "react-native";
import { useSubmission } from "./useSubmission";
import type { Drafts } from "../drafts";
import { type OfficeClient } from "@office-bot/client";
import type { Summary } from "@office-bot/shared";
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
  drafts: Drafts;
  screen: Screen;
  visible: boolean;
  onChat: (target: ChatTarget) => void;
  onOpen: (screen: Exclude<Screen, { kind: "list" }>) => void;
  onBack: () => void;
}
function selectedTicket(screen: Screen) {
  if (screen.kind === "edit") {
    return screen.original?.id;
  }

  return screen.kind === "details" ? screen.id : undefined;
}

export function Tickets(props: TicketsProps) {
  const { client, live, summary, drafts, officeReady, onOpen } = props;
  if (props.screen.kind === "list") {
    return (
      <TicketList
        client={client}
        live={live}
        summary={summary}
        drafts={drafts}
        officeReady={officeReady}
        onNew={() => onOpen({ kind: "edit" })}
        onOpen={(id) => onOpen({ kind: "details", id })}
      />
    );
  }

  return <TicketPage {...props} screen={props.screen} />;
}

function TicketPage({
  client,
  live,
  summary,
  officeReady,
  drafts,
  screen,
  onOpen,
  onChat,
  onBack: back,
  visible,
}: TicketsProps & { screen: Exclude<Screen, { kind: "list" }> }) {
  const offset = 0;
  const currentBack = useRef<(() => void) | undefined>(undefined);
  useLayoutEffect(() => {
    currentBack.current = visible ? back : undefined;

    return () => {
      currentBack.current = undefined;
    };
  }, [visible, back]);
  const selected = selectedTicket(screen);
  const load = useCallback(async () => {
    const page = await client.tickets(offset, selected);
    drafts.cacheBoard(offset, selected, page);

    return page;
  }, [client, drafts, offset, selected]);
  const { data, error, ready } = useLive(load, live, "board");
  const board = data ?? drafts.cachedBoard(offset, selected);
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
    ({ type }) => {
      if (!currentBack.current) {
        return;
      }
      if (type === "comment" || type === "answerTicket") {
        Keyboard.dismiss();
      } else {
        currentBack.current();
      }
    },
  );
  let content: ReactNode;
  switch (screen.kind) {
    case "edit":
      content = (
        <TicketEditor
          client={client}
          live={live}
          ticket={screen.original}
          goals={board?.goals ?? []}
          drafts={drafts}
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
          key={ticket.id}
          drafts={drafts}
          client={client}
          office={summary.office.name}
          ticket={ticket}
          status={ticketStatus(ticket, board)}
          goal={board?.goals?.find((item) => item.id === ticket.goalId)?.name}
          agents={summary.agents}
          busy={busy}
          onSave={onSave}
          onBack={back}
          onChat={onChat}
          onOpen={(id) => onOpen({ kind: "details", id })}
          onEdit={() => onOpen({ kind: "edit", original: ticket })}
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
