import { useState } from "react";
import { pendingQuestion, rejected, type Ticket } from "#shared/work/tickets";
import { TicketEditor, type TicketEditorProps } from "./TicketEditor";
import { TicketConsultation } from "./TicketConsultation";
import { AnswerTicket, ApprovalStatus } from "./TicketQuestions";

type TicketDialogProps = Omit<TicketEditorProps, "onOpenDependency">;

export function TicketDialog(props: TicketDialogProps) {
  const [path, setPath] = useState<Ticket[]>([]);
  const linked = path.at(-1);

  return (
    <TicketDetails
      key={linked?.id}
      {...props}
      item={linked ?? props.item}
      onOpenDependency={(ticket) => setPath([...path, ticket])}
      onClose={linked ? () => setPath(path.slice(0, -1)) : props.onClose}
      onChat={(address) => {
        props.onChat(address);
        if (linked) {
          props.onClose();
        }
      }}
    />
  );
}

function TicketDetails(props: TicketEditorProps) {
  const { board, assignments, onClose } = props;
  const item = props.item && "id" in props.item ? props.item : undefined;
  const live = item
    ? (board.tickets.find((ticket) => ticket.id === item.id) ?? item)
    : undefined;
  if (live?.status === "consulting") {
    return (
      <TicketConsultation
        ticket={live}
        question={live.questions!.at(-1)!}
        onChat={props.onChat}
        assignments={assignments}
        onClose={onClose}
      />
    );
  }
  const question = live && pendingQuestion(live);
  if (live && question) {
    return (
      <AnswerTicket
        key={live.version}
        ticket={live}
        question={question}
        onChat={props.onChat}
        assignments={assignments}
        onClose={onClose}
      />
    );
  }

  if (live && (live.approval || rejected(live))) {
    return (
      <ApprovalStatus
        ticket={live}
        assignments={assignments}
        onChat={props.onChat}
        onClose={onClose}
      />
    );
  }

  return (
    <TicketEditor key={live?.version} {...props} item={live ?? props.item} />
  );
}
