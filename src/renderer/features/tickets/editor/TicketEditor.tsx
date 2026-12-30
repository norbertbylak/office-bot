import { officeOwnerId } from "#shared/office/team";
import { GoalSelect } from "../GoalSelect";
import { TicketChats } from "./TicketChats";
import { useState } from "react";
import { TicketTitle } from "./TicketTitle";
import { AttachFiles, TicketFiles } from "./TicketFiles";
import { MarkdownReply } from "../../../shared/markdown/MarkdownReply";
import { editableFields } from "../editableFields";
import { useDraft } from "../../../shared/workspace/drafts";
import { useTranslation } from "react-i18next";
import { GitBranch, Ticket as TicketIcon, Pause } from "lucide-react";
import { revisionOf } from "#shared/work/revision";
import { ownerReply } from "#shared/work/decision";
import {
  ticketLimits,
  ticketLocked,
  isAutomaticStatus,
  pendingQuestion,
  rejected,
  type Ticket,
  type TicketDraft,
} from "#shared/work/tickets";
import {
  remainingDependencies,
  referencingTicket,
  sameProject,
  retainedProject,
} from "#shared/work/dependencies";
import { MentionInput } from "../../../shared/mentions/MentionInput";
import { useMentionText } from "../../../shared/mentions/MentionText";
import { TicketDiscussion } from "./TicketDiscussion";
import { Dependencies } from "./Dependencies";
import { RecoveryNotice } from "./RecoveryNotice";
import { TicketConsultation } from "./TicketConsultation";
import { stageLabel } from "../../../shared/work/stageLabel";
import { StageMark } from "../../../shared/work/StageMark";
import { WorkSelect } from "../../../shared/work/WorkSelect";
import { DeleteButton } from "../../../ui/DeleteButton";
import { Button } from "../../../ui/Controls";
import {
  Owner,
  Sheet,
  WorkError,
  caption,
  useWorkAction,
  type WorkProps,
} from "../../../shared/work/WorkUI";
import { AnswerTicket, ApprovalStatus } from "./TicketQuestions";

interface EditorProps extends Pick<
  WorkProps,
  "assignments" | "locations" | "board" | "onChat" | "Review"
> {
  item: Ticket | TicketDraft | undefined;
  onCreated?: (status: string) => void;
  onClose: () => void;
}

interface EditProps extends EditorProps {
  onOpenDependency: (ticket: Ticket) => void;
}

export function TicketEditor(props: EditorProps) {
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

function TicketDetails(props: EditProps) {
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
    <EditTicket key={live?.version} {...props} item={live ?? props.item} />
  );
}

function EditTicket({
  item: initial,
  onCreated,
  onOpenDependency,
  Review,
  onClose,
  assignments,
  locations,
  board,
  onChat,
}: EditProps) {
  const { t } = useTranslation();
  const [folderError, setFolderError] = useState(false);
  const saved = initial && "id" in initial ? initial : undefined;
  const createKey = initial ? "ticket:guide" : "ticket:new";
  const key = saved
    ? (`ticket:${saved.id}:${saved.version}` as const)
    : createKey;
  const [editingDescription, setEditingDescription] = useState(!saved);
  const [choosing, setChoosing] = useState(false);
  const {
    value: stored,
    change: setDraft,
    discard,
    dirty,
  } = useDraft(key, (): TicketDraft => {
    return initial
      ? editableFields(initial)
      : { title: "", description: "", status: "backlog", agentId: null };
  });
  const current = useMentionText(stored.description, stored.mentions);
  const draft = {
    ...stored,
    description: current.text,
    mentions: current.mentions,
  };
  const { submit, error, pending } = useWorkAction();
  const locked = Boolean(saved && ticketLocked(saved));
  const project =
    retainedProject(saved, draft.agentId) ??
    (draft.agentId ? locations.selected[draft.agentId] : null) ??
    null;
  const dependencies = draft.dependsOn ?? [];
  const byId = new Map(board.tickets.map((ticket) => [ticket.id, ticket]));
  const incompatible = dependencies.some(
    (id) => !sameProject(byId.get(id)?.project, project),
  );
  const waiting = remainingDependencies(dependencies, (id) => byId.get(id));
  const held = draft.status === "todo" && waiting.length > 0;
  const invalid =
    (draft.newGoal !== undefined && !draft.newGoal.trim()) ||
    incompatible ||
    (draft.status === "done" && waiting.length > 0);
  const mine = draft.agentId === officeOwnerId;
  const replyFirst = saved && ownerReply(saved);
  const discussion = saved && (
    <TicketDiscussion
      ticket={saved}
      assignments={assignments}
      allowComments
      dirty={dirty}
    />
  );
  const queue = Boolean(!mine && draft.agentId && draft.status === "todo");
  const patch = (change: Partial<TicketDraft>) =>
    setDraft({ ...draft, ...change });

  const referencedBy =
    saved && referencingTicket(board.tickets, new Set([saved.id]));
  const disabled = locked || pending || choosing;
  const saveLabel = saved ? t("jobs.save") : t("jobs.create");
  const stages = board.statuses.filter(
    ({ id }) => !isAutomaticStatus(id) || id === draft.status,
  );
  const waitingStage = waiting.length
    ? board.statuses.find(({ id }) => id === "waiting")
    : undefined;

  return (
    <Sheet
      wide
      title={
        <span className="flex items-center gap-2.5">
          <TicketIcon size={17} className="text-accent" />
          {saved ? "TASK-" + saved.id : t("jobs.newTask")}
        </span>
      }
      onClose={onClose}
    >
      <form
        className="flex min-h-0 flex-col"
        onSubmit={(event) => {
          event.preventDefault();
          if (!disabled && !invalid && draft.title.trim()) {
            const finish =
              event.nativeEvent.submitter?.getAttribute("value") === "done";
            submit(
              {
                type: "ticket",
                draft: editableFields(
                  finish ? { ...draft, status: "done" } : draft,
                ),
                ...(draft.newGoal && { newGoal: draft.newGoal }),
                ...(draft.removedFiles?.length && {
                  removedFiles: draft.removedFiles,
                }),
                ...(draft.uploads?.length && {
                  uploads: { key, ids: draft.uploads.map((file) => file.id) },
                }),
                ...(saved && { current: revisionOf(saved) }),
              },
              () => {
                discard();
                if (!saved) {
                  onCreated?.(finish ? "done" : draft.status);
                }
                onClose();
              },
            );
          }
        }}
      >
        <div className="min-h-0 overflow-y-auto scrollbar-none">
          <div className="grid sm:grid-cols-[minmax(0,1fr)_16rem]">
            <div className="flex min-w-0 flex-col gap-5 p-6 sm:p-7">
              <TicketTitle
                creating={!saved}
                disabled={disabled}
                value={draft.title}
                onChange={(title) => patch({ title })}
              />
              {replyFirst && discussion}
              {saved?.status === "blocked" &&
                saved.agentId &&
                saved.agentId !== officeOwnerId && (
                  <RecoveryNotice
                    ticket={saved}
                    assignments={assignments}
                    Review={Review}
                    onChat={onChat}
                    onClose={onClose}
                    dirty={dirty}
                    disabled={disabled}
                    onResume={() =>
                      submit({
                        type: "resumeTicket",
                        current: revisionOf(saved),
                      })
                    }
                  />
                )}
              <div className="space-y-2">
                {saved && (
                  <h3 className="text-xs font-medium text-muted">
                    {t("jobs.description")}
                  </h3>
                )}
                {editingDescription && !locked ? (
                  <MentionInput
                    inline={!saved}
                    focusOnMount={Boolean(saved)}
                    label={t("jobs.description")}
                    mentions={draft.mentions}
                    disabled={disabled}
                    maxLength={ticketLimits.description}
                    value={draft.description}
                    onChange={(description, mentions) =>
                      patch({ description, mentions })
                    }
                    placeholder={t("jobs.describe")}
                  />
                ) : (
                  <div className="relative rounded text-sm leading-relaxed has-[button:hover]:bg-raised [&_.chat-markdown_a]:relative [&_.chat-markdown_a]:z-10 [&_.chat-markdown_button]:relative [&_.chat-markdown_button]:z-10">
                    {draft.description ? (
                      <MarkdownReply
                        text={draft.description}
                        mentions={draft.mentions}
                      />
                    ) : (
                      t("jobs.describe")
                    )}
                    {!disabled && (
                      <button
                        type="button"
                        className="absolute inset-0 rounded"
                        aria-label={t("jobs.editDescription")}
                        onClick={() => setEditingDescription(true)}
                      />
                    )}
                  </div>
                )}
              </div>
              <TicketFiles
                owner={saved?.id ?? key}
                files={
                  saved?.files?.filter(
                    (file) => !draft.removedFiles?.includes(file.id),
                  ) ?? []
                }
                uploads={draft.uploads ?? []}
                draftKey={key}
                onRemove={
                  disabled
                    ? undefined
                    : (file, staged) =>
                        staged
                          ? setDraft({
                              ...draft,
                              uploads:
                                draft.uploads?.filter(
                                  (item) => item.id !== file.id,
                                ) ?? [],
                            })
                          : setDraft({
                              ...draft,
                              removedFiles: [
                                ...(draft.removedFiles ?? []),
                                file.id,
                              ],
                            })
                }
              />
              {!locked && (
                <AttachFiles
                  draftKey={key}
                  draft={draft}
                  disabled={disabled}
                  onChoosing={setChoosing}
                  onUploads={(uploads) => setDraft({ ...draft, uploads })}
                />
              )}
              <Dependencies
                tickets={board.tickets}
                current={saved?.id}
                project={project}
                selected={dependencies}
                onOpen={onOpenDependency}
                onChange={(dependsOn) => patch({ dependsOn })}
                disabled={disabled}
              />
              {invalid && (
                <p role="alert" className="text-xs text-coral">
                  {t(incompatible ? "jobs.invalidLink" : "jobs.openLink")}
                </p>
              )}
              {!replyFirst && discussion}
              {saved?.syncError &&
                draft.status === "review" &&
                saved.description === draft.description && (
                  <p className="text-xs text-accent">{t("jobs.prFailed")}</p>
                )}
            </div>
            <aside className="min-w-0 space-y-5 border-t border-line/70 bg-stage/30 p-5 sm:border-t-0 sm:border-l sm:py-7">
              <Owner
                assignments={assignments}
                locations={locations}
                optional
                disabled={disabled}
                value={draft.agentId}
                onChange={(agentId) => patch({ agentId: agentId || null })}
              />
              <div className={caption}>
                {t("jobs.stage")}
                <WorkSelect
                  label={t("jobs.stage")}
                  value={draft.status}
                  disabled={disabled}
                  choices={stages.map((stage) => {
                    const display =
                      stage.id === "todo" && waitingStage
                        ? waitingStage
                        : stage;

                    return {
                      value: stage.id,
                      label: stageLabel(t, display.id, display.label),
                      icon: <StageMark status={display.id} />,
                    };
                  })}
                  onChange={(status) => patch({ status })}
                />
              </div>
              <GoalSelect
                goals={board.goals}
                goalId={draft.goalId}
                newGoal={draft.newGoal}
                disabled={disabled}
                onSelect={(goalId) =>
                  setDraft({ ...draft, goalId, newGoal: undefined })
                }
                onCreate={(newGoal) => setDraft({ ...draft, newGoal })}
              />
              {saved?.worktreeProject && (
                <div>
                  <button
                    type="button"
                    className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-xs text-muted hover:bg-hover hover:text-ink"
                    onClick={() => {
                      setFolderError(false);
                      void window.officeBot
                        .showTicketFolder(saved.id)
                        .catch(() => setFolderError(true));
                    }}
                  >
                    <GitBranch size={15} />
                    {t("jobs.openWorktree")}
                  </button>
                  {folderError && <WorkError />}
                </div>
              )}
              {saved && (
                <TicketChats
                  ticket={saved}
                  assignments={assignments}
                  onChat={onChat}
                  onClose={onClose}
                />
              )}
            </aside>
          </div>
        </div>
        {error && (
          <div className="px-6 py-2">
            <WorkError />
          </div>
        )}
        <footer className="flex shrink-0 flex-wrap items-center justify-end gap-3 border-t border-line/70 px-6 py-4">
          {saved && !ticketLocked(saved) && (
            <DeleteButton
              key={saved.activity?.length ?? 0}
              name={`TASK-${saved.id} · ${saved.title}`}
              label={t("removal.ticket", { id: String(saved.id) })}
              description={t("removal.ticketDetail")}
              disabled={pending}
              blockedReason={
                referencedBy &&
                t("removal.referencedBy", { id: String(referencedBy.id) })
              }
              onConfirm={async () => {
                await window.officeBot.changeWork(
                  {
                    type: "deleteTicket",
                    current: revisionOf(saved),
                    position: saved.activity?.length ?? 0,
                  },
                  crypto.randomUUID(),
                );
                onClose();

                return "removed";
              }}
            />
          )}
          {!draft.agentId &&
            draft.status === "todo" &&
            draft.description.includes("@") && (
              <p className="mr-auto flex-1 text-xs text-muted">
                {t("jobs.firstWorker")}
              </p>
            )}
          {(held || queue || (!mine && draft.status === "backlog")) && (
            <p className="mr-auto min-w-36 flex-1 text-xs text-muted">
              {held
                ? t("jobs.waitingFor", {
                    tickets: waiting.map((id) => "TASK-" + id).join(", "),
                  })
                : t(queue ? "jobs.auto" : "jobs.held")}
            </p>
          )}
          {saved?.status === "running" && (
            <Button
              className="h-9"
              disabled={pending}
              onClick={() =>
                submit({ type: "pauseTicket", current: revisionOf(saved) })
              }
            >
              <Pause />
              {t("jobs.pauseTicket")}
            </Button>
          )}
          {!locked && (
            <>
              <Button
                tone="ghost"
                className="h-9"
                disabled={pending}
                onClick={() => {
                  if (dirty) {
                    discard();
                  }
                  onClose();
                }}
              >
                {t(dirty ? "jobs.discard" : "station.cancel")}
              </Button>
              <Button
                tone="primary"
                type="submit"
                className="h-9"
                disabled={disabled || invalid || !draft.title.trim()}
              >
                {queue && !held ? t("jobs.queue") : saveLabel}
              </Button>
              {saved && mine && draft.status !== "done" && (
                <Button
                  type="submit"
                  value="done"
                  className="h-9"
                  disabled={
                    disabled ||
                    invalid ||
                    waiting.length > 0 ||
                    !draft.title.trim()
                  }
                >
                  {t("jobs.markDone")}
                </Button>
              )}
            </>
          )}
        </footer>
      </form>
    </Sheet>
  );
}
