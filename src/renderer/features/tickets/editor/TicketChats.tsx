import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import type { Ticket } from "#shared/work/tickets";
import { PetPortrait } from "../../../shared/avatars/PetPortrait";
import { useWorkspaceQuery } from "../../../shared/workspace/useWorkspaceQuery";
import type { WorkProps } from "../../../shared/work/WorkUI";
import { ConversationStamp } from "../../../shared/work/ConversationStamp";

interface ChatProps extends Pick<WorkProps, "assignments" | "onChat"> {
  ticket: Ticket;
  goalThread?: string | undefined;
  onClose: () => void;
}

export function TicketChats({
  ticket,
  goalThread,
  assignments,
  onChat,
  onClose,
}: ChatProps) {
  const { t } = useTranslation();
  const read = useCallback(
    () => window.officeBot.history(ticket.id),
    [ticket.id],
  );
  const { data, failed } = useWorkspaceQuery("history", read);
  if (failed) {
    return (
      <p role="alert" className="text-xs text-accent">
        {t("live.storageError")}
      </p>
    );
  }
  // History puts the worker thread before chats that only reference the ticket.
  const remaining = new Map(
    assignments.map((member) => [member.agent.id, member]),
  );
  const choices = (data ?? []).flatMap((conversation) => {
    const member = remaining.get(conversation.agentId);
    if (!member || conversation.thread === goalThread) {
      return [];
    }
    remaining.delete(conversation.agentId);

    return [{ conversation, member }];
  });

  if (!choices.length) {
    return null;
  }

  return (
    <div
      role="group"
      aria-label={t("jobs.openChat")}
      className="min-w-0 space-y-1.5"
    >
      <h3 className="text-xs font-medium text-muted">
        {t("jobs.openChat")} · {choices.length}
      </h3>
      <div className="grid gap-2">
        {choices.map(({ conversation, member }) => {
          const { last, title, thread } = conversation;
          const name = member.agent.name;
          const label = t("jobs.openChat") + " · " + name;

          return (
            <button
              type="button"
              key={thread}
              className="min-w-0 rounded-xl border border-line bg-raised/60 px-2.5 py-2 text-left transition-colors hover:border-accent/50 hover:bg-hover"
              aria-label={label}
              aria-describedby={"chat-" + thread}
              title={last?.preview || title}
              onClick={() => {
                onChat(conversation);
                onClose();
              }}
            >
              <span id={"chat-" + thread} className="block space-y-1">
                <span className="flex flex-wrap items-center justify-between gap-x-1 gap-y-0.5">
                  <span className="flex min-w-0 items-center gap-1.5 text-[13px] font-medium">
                    <PetPortrait
                      index={member.avatarIndex}
                      className="size-6 shrink-0 object-contain"
                    />
                    <span className="truncate">{name}</span>
                  </span>
                  <ConversationStamp last={last} />
                </span>
                <span className="block truncate text-xs text-muted">
                  {last?.preview || title}
                </span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
