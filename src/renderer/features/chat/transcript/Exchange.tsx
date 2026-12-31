import type { ReactNode } from "react";
import { LoaderCircle, ShieldCheck } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { Turn } from "#shared/chat/conversation";
import { MentionText } from "../../../shared/mentions/MentionText";
import { MarkdownReply } from "../../../shared/markdown/MarkdownReply";
import { providerDetails } from "../../../shared/providers/providerDetails";
import {
  ChatResults,
  TicketChips,
  type ChatWork,
} from "../attachments/ChatTickets";
import type { ChatWorkIndex } from "../attachments/chatWork";
import { ChatFiles } from "../attachments/ChatFiles";
import { TurnActivity } from "./TurnActivity";

interface ExchangeProps {
  action: ReactNode;
  access: ReactNode;
  review: ReactNode;
  index: ChatWorkIndex;
  turn: Turn;
  work: ChatWork;
  avatarIndex: number;
  agentName: string;
}

export function Exchange({
  action,
  access,
  review,
  index,
  work,
  turn,
  avatarIndex,
  agentName,
}: ExchangeProps) {
  const { t } = useTranslation();
  const preview = turn.status === "running";
  const removed = turn.steps.find((step) => step.kind === "ticketsDeleted");
  const permission = turn.steps.find((step) => step.kind === "accessGranted");
  const { cli: provider, login } = providerDetails[turn.provider];

  const updates = turn.steps.some((step) => step.updatedTicketIds)
    ? [...new Set(turn.steps.flatMap((step) => step.updatedTicketIds ?? []))]
    : undefined;
  const addedAgentIds = turn.steps.find(
    (step) => step.kind === "teamAdded",
  )?.addedAgentIds;
  const flowId = turn.steps.findLast((step) => step.flowId)?.flowId;

  return (
    <article className="space-y-2">
      {!turn.ticketContinuation && turn.ticketIds?.length ? (
        <TicketChips
          items={index.attached(turn.ticketIds)}
          onTicket={work.onTicket}
        />
      ) : null}
      {turn.files.length > 0 && (
        <div className="flex justify-end">
          <ChatFiles files={turn.files} />
        </div>
      )}
      {turn.text && (
        <p className="ml-auto w-fit max-w-[90%] rounded-2xl rounded-br-sm bg-hover px-3.5 py-2 whitespace-pre-wrap wrap-anywhere">
          <MentionText text={turn.text} mentions={turn.mentions} />
        </p>
      )}
      <TurnActivity
        turn={turn}
        avatarIndex={avatarIndex}
        agentName={agentName}
      />
      {access}
      {removed && (
        <p className="rounded-xl bg-raised px-3 py-2 text-[13px]">
          {t("work.ticketsDeleted")} · {removed.detail}
        </p>
      )}
      {turn.status === "complete" && permission?.granted ? (
        <p className="flex items-center gap-2 rounded-xl bg-raised px-3 py-2 text-[13px]">
          <ShieldCheck className="size-4 shrink-0 text-accent" />
          {permission.detail} · {t(`access.${permission.granted}`)}
        </p>
      ) : (
        !removed &&
        !access &&
        turn.reply && (
          <div
            className={
              preview ? "space-y-2 border-l-2 border-accent/50 pl-3" : undefined
            }
          >
            <MarkdownReply text={turn.reply} />
            {preview && (
              <div
                role="status"
                className="flex items-center gap-1.5 text-xs font-medium text-accent"
              >
                <LoaderCircle
                  aria-hidden="true"
                  className="size-3.5 motion-safe:animate-spin"
                />
                {t("work.replyPreview")}
              </div>
            )}
          </div>
        )
      )}
      {turn.status === "complete" && (
        <ChatResults
          index={index}
          turn={turn.id}
          flowId={flowId}
          addedAgentIds={addedAgentIds}
          updatedTicketIds={updates}
          {...work}
        />
      )}
      {turn.status !== "complete" && turn.status !== "running" && (
        <p className="whitespace-pre-wrap wrap-anywhere">
          {t(`live.${turn.status}`, { provider, login })}
        </p>
      )}
      {action}
      {review}
    </article>
  );
}
