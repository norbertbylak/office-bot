import { DecisionButton } from "./DecisionButton";
import { useMentionText } from "../../../shared/mentions/MentionText";
import { TicketChats } from "./TicketChats";
import { useState } from "react";
import { answerKey } from "#shared/workspace/drafts";
import { AttachFiles, TicketFiles } from "./TicketFiles";
import { useDraft } from "../../../shared/workspace/drafts";
import {
  ConsultationNote,
  TicketDiscussion,
  useChoiceLabel,
} from "./TicketDiscussion";
import { TicketComposer } from "./TicketComposer";
import { useTranslation } from "react-i18next";
import { Check, RotateCcw } from "lucide-react";
import type { Assignment } from "#shared/office/team";
import { canAnswer, outputVersion } from "#shared/work/decision";
import { revisionOf } from "#shared/work/revision";
import {
  rejected,
  type Ticket,
  type TicketQuestion,
} from "#shared/work/tickets";
import { MarkdownReply } from "../../../shared/markdown/MarkdownReply";
import { PetPortrait } from "../../../shared/avatars/PetPortrait";
import {
  Sheet,
  useWorkAction,
  WorkError,
  type WorkProps,
} from "../../../shared/work/WorkUI";
import { Button } from "../../../ui/Controls";

interface DiscussionProps {
  ticket: Ticket;
  assignments: readonly Assignment[];
}

interface AnswerProps extends DiscussionProps, Pick<WorkProps, "onChat"> {
  question: TicketQuestion;
  onClose: () => void;
}

export function AnswerTicket({
  ticket,
  question,
  onChat,
  assignments,
  onClose,
}: AnswerProps) {
  const { t } = useTranslation();
  const key = answerKey(ticket, question.id);
  const [choosing, setChoosing] = useState(false);
  const {
    value: draft,
    change,
    discard,
    dirty,
  } = useDraft(key, () => ({
    choice: null,
    comment: "",
  }));
  const materials = question.requestType === "materials";
  const { choice, uploads = [] } = draft;
  const { text: comment, mentions } = useMentionText(
    draft.comment,
    draft.mentions,
  );
  const { submit, error, pending } = useWorkAction();
  const author = assignments.find(
    ({ agent }) => agent.id === question.agentId,
  )!;
  const label = useChoiceLabel();
  const decision = question.requestType === "decision";
  const needsConfirmation = decision || question.isOutput;
  const disabled = pending || choosing;
  const canSend =
    !disabled &&
    (!needsConfirmation || choice === "changes") &&
    canAnswer(question, { choice, comment, files: uploads });
  let title: string = t("jobs.forYou");
  if (decision) {
    title = t("jobs.decision");
  } else if (materials) {
    title = t("jobs.materials");
  } else if (question.isOutput) {
    title = t("jobs.approval");
  }

  const revision = outputVersion(ticket);
  let hint: string = t("jobs.returnTo", { name: author.agent.name });
  let placeholder: string = t(choice ? "jobs.addDetail" : "jobs.commentHint");
  if (materials) {
    placeholder = uploads.length
      ? t("jobs.optionalComment")
      : t("jobs.materialHint");
  } else if (question.isOutput) {
    placeholder = t(
      choice === "changes" ? "jobs.changeHint" : "jobs.addDetail",
    );
    if (!choice) {
      placeholder = t("jobs.optionalComment");
      hint = t("jobs.chooseDecision");
    }
  }

  function answer(selected = choice) {
    if (
      disabled ||
      !canAnswer(question, { choice: selected, comment, files: uploads })
    ) {
      return;
    }
    submit(
      {
        type: "answerTicket",
        current: revisionOf(ticket),
        reply: { choice: selected, comment, mentions },
        ...(uploads.length && { uploadIds: uploads.map((file) => file.id) }),
      },
      () => {
        discard();
        onClose();
      },
    );
  }

  return (
    <Sheet wide title={"TASK-" + ticket.id + " · " + title} onClose={onClose}>
      <div className="min-h-0 overflow-y-auto scrollbar-none">
        <div className="grid sm:grid-cols-[minmax(0,1fr)_16rem]">
          <div className="min-w-0 space-y-5 p-6 sm:p-7">
            <h2
              data-sheet-focus
              tabIndex={-1}
              className="text-2xl leading-tight font-semibold tracking-tight wrap-anywhere"
            >
              {ticket.title}
            </h2>
            <div className="space-y-3 rounded-2xl border border-line bg-raised/60 p-4">
              <div className="flex items-center gap-2 text-sm font-medium">
                <PetPortrait
                  index={author.avatarIndex}
                  className="size-7 object-contain"
                />
                {author.agent.name}
                {question.isOutput && (
                  <span className="ml-auto text-xs text-muted">
                    {t("jobs.revision", { number: String(revision) })}
                  </span>
                )}
              </div>
              {question.isOutput ? (
                <div className="text-sm leading-relaxed">
                  <MarkdownReply text={question.text} />
                </div>
              ) : (
                <p className="text-sm leading-relaxed whitespace-pre-wrap wrap-anywhere">
                  {question.text}
                </p>
              )}
              <ConsultationNote question={question} assignments={assignments} />
              {needsConfirmation && (
                <div className="flex flex-wrap gap-2">
                  {["approve", "reject"].map((option) => (
                    <DecisionButton
                      key={option}
                      operation={question.text}
                      consequence={
                        question.isOutput && option === "approve"
                          ? t(
                              ticket.approval?.runId
                                ? "jobs.continueFlow"
                                : "jobs.closeApproval",
                            )
                          : undefined
                      }
                      action={label(question, option)}
                      disabled={pending}
                      onConfirm={() => answer(option)}
                    />
                  ))}
                </div>
              )}
              {!decision && question.suggestions.length > 0 && (
                <div
                  role="group"
                  aria-label={t("jobs.suggestions")}
                  className="flex flex-wrap gap-2"
                >
                  {question.suggestions
                    .filter(
                      (option) => !needsConfirmation || option === "changes",
                    )
                    .map((option) => (
                      <button
                        key={option}
                        type="button"
                        aria-pressed={choice === option}
                        className="inline-flex max-w-full items-center gap-1.5 rounded-xl border border-line bg-panel px-3 py-2 text-left text-[13px] wrap-anywhere hover:border-muted aria-pressed:border-accent/70 aria-pressed:bg-accent/10 aria-pressed:text-accent"
                        onClick={() =>
                          change({
                            ...draft,
                            choice: choice === option ? null : option,
                            comment,
                            mentions,
                          })
                        }
                      >
                        {choice === option && (
                          <Check size={14} className="shrink-0" />
                        )}
                        {label(question, option)}
                      </button>
                    ))}
                </div>
              )}
            </div>
            {materials && (
              <div className="space-y-3">
                <TicketFiles
                  owner={key}
                  files={uploads}
                  onRemove={
                    disabled
                      ? undefined
                      : (file) =>
                          change({
                            ...draft,
                            uploads: uploads.filter(
                              (item) => item.id !== file.id,
                            ),
                          })
                  }
                />
                <AttachFiles
                  draftKey={key}
                  draft={draft}
                  disabled={disabled}
                  onChoosing={setChoosing}
                  onUploads={(files) => change({ ...draft, uploads: files })}
                />
              </div>
            )}
            {!decision && (
              <TicketComposer
                answer
                mentions={mentions}
                value={comment}
                placeholder={placeholder}
                pending={disabled}
                canSend={canSend}
                onChange={(value, ranges) =>
                  change({ ...draft, comment: value, mentions: ranges })
                }
                onSend={() => {
                  if (canSend) {
                    answer();
                  }
                }}
              />
            )}
            {error && <WorkError />}
            <footer className="flex items-center justify-between gap-3">
              <p className="flex-1 text-xs text-muted">
                {decision
                  ? t("jobs.decisionHint", { name: author.agent.name })
                  : hint}
              </p>
              {dirty && (
                <button
                  type="button"
                  className="text-xs text-muted hover:text-ink"
                  disabled={disabled}
                  onClick={discard}
                >
                  {t("jobs.discard")}
                </button>
              )}
            </footer>
            {ticket.description && (
              <MarkdownReply
                text={ticket.description}
                mentions={ticket.mentions}
              />
            )}
            <TicketFiles owner={ticket.id} files={ticket.files ?? []} />
            <TicketDiscussion ticket={ticket} assignments={assignments} />
          </div>
          <aside className="min-w-0 border-t border-line/70 bg-stage/30 p-5 sm:border-t-0 sm:border-l sm:py-7">
            <TicketChats
              ticket={ticket}
              assignments={assignments}
              onChat={onChat}
              onClose={onClose}
            />
          </aside>
        </div>
      </div>
    </Sheet>
  );
}

interface ApprovalStatusProps
  extends DiscussionProps, Pick<WorkProps, "onChat"> {
  onClose: () => void;
}

export function ApprovalStatus({
  ticket,
  assignments,
  onChat,
  onClose,
}: ApprovalStatusProps) {
  const { t } = useTranslation();
  const { submit, error, pending } = useWorkAction();

  const blocked = ticket.status === "blocked" && !rejected(ticket);
  let status: string = t("jobs.revising");
  if (rejected(ticket)) {
    status = t("jobs.rejected");
  } else if (ticket.approval?.cancelled) {
    status = t("jobs.cancelled");
  } else if (blocked) {
    status = t("jobs.revisionBlocked");
  } else if (ticket.status === "done") {
    status = t("jobs.approved");
  }

  return (
    <Sheet title={"TASK-" + ticket.id + " · " + status} onClose={onClose}>
      <div className="space-y-5">
        <h2
          data-sheet-focus
          tabIndex={-1}
          className="text-lg font-semibold wrap-anywhere"
        >
          {ticket.title}
        </h2>
        {ticket.description && (
          <MarkdownReply text={ticket.description} mentions={ticket.mentions} />
        )}
        <TicketFiles owner={ticket.id} files={ticket.files ?? []} />
        <TicketDiscussion ticket={ticket} assignments={assignments} />
        {ticket.note && (
          <p className="text-sm whitespace-pre-wrap wrap-anywhere">
            {ticket.note}
          </p>
        )}
        {error && <WorkError />}
        <footer className="flex flex-wrap justify-between gap-2">
          <TicketChats
            ticket={ticket}
            assignments={assignments}
            onChat={onChat}
            onClose={onClose}
          />
          {blocked && (
            <Button
              tone="primary"
              disabled={pending}
              onClick={() =>
                submit(
                  {
                    type: "retryRevision",
                    current: revisionOf(ticket),
                  },
                  onClose,
                )
              }
            >
              <RotateCcw />
              {t("jobs.retryRevision")}
            </Button>
          )}
        </footer>
      </div>
    </Sheet>
  );
}
