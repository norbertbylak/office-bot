import { MarkdownReply } from "../../../shared/markdown/MarkdownReply";
import { TicketFiles } from "./TicketFiles";
import { ArrowRight, MessageCircleQuestion } from "lucide-react";
import { TicketDiscussion } from "./TicketDiscussion";
import { TicketChats } from "./TicketChats";
import { useTranslation } from "react-i18next";
import type { Assignment } from "#shared/office/team";
import { revisionOf } from "#shared/work/revision";
import type { Ticket, TicketQuestion } from "#shared/work/tickets";
import { PetPortrait } from "../../../shared/avatars/PetPortrait";
import {
  Sheet,
  useWorkAction,
  WorkError,
  type WorkProps,
} from "../../../shared/work/WorkUI";
import { Button } from "../../../ui/Controls";

interface ContextProps {
  assignments: readonly Assignment[];
  question: TicketQuestion;
}

interface ConsultationProps extends ContextProps, Pick<WorkProps, "onChat"> {
  ticket: Ticket;
  onClose: () => void;
}

export function TicketConsultation({
  ticket,
  question,
  assignments,
  onChat,
  onClose,
}: ConsultationProps) {
  const { t } = useTranslation();
  const { submit, pending, error } = useWorkAction();
  const author = assignments.find(
    ({ agent }) => agent.id === question.agentId,
  )!;
  const advisor = assignments.find(
    ({ agent }) => agent.id === question.consultation?.agentId,
  );

  return (
    <Sheet
      title={"TASK-" + ticket.id + " · " + t("jobs.consulting")}
      onClose={onClose}
    >
      <div className="space-y-5">
        <h2 className="text-lg font-semibold wrap-anywhere">{ticket.title}</h2>
        <TicketFiles owner={ticket.id} files={ticket.files ?? []} />
        <div className="space-y-3 rounded-2xl border border-line bg-raised/60 p-4">
          <div className="flex items-center gap-2 text-sm font-medium">
            <PetPortrait
              index={author.avatarIndex}
              className="size-7 shrink-0 object-contain"
            />
            <span className="truncate">{author.agent.name}</span>
            <ArrowRight size={15} className="shrink-0 text-muted" />
            {advisor && (
              <PetPortrait
                index={advisor.avatarIndex}
                className="size-7 shrink-0 object-contain"
              />
            )}
            <span className="truncate">
              {advisor?.agent.name ?? t("removal.deletedAgent")}
            </span>
          </div>
          <div className="text-sm leading-relaxed">
            <MarkdownReply text={question.text} />
          </div>
        </div>
        <p className="text-sm text-muted">
          {t("jobs.consultHint", {
            name: advisor?.agent.name ?? t("removal.deletedAgent"),
          })}
        </p>
        {error && <WorkError />}
        <div className="flex justify-end">
          <Button
            disabled={pending}
            onClick={() =>
              submit({
                type: "takeQuestion",
                current: revisionOf(ticket),
              })
            }
          >
            <MessageCircleQuestion />
            {t("jobs.takeQuestion")}
          </Button>
        </div>
        <TicketChats
          ticket={ticket}
          assignments={assignments}
          onChat={onChat}
          onClose={onClose}
        />
        <TicketDiscussion ticket={ticket} assignments={assignments} />
      </div>
    </Sheet>
  );
}
