import { useState, type SubmitEvent } from "react";
import { useTranslation } from "react-i18next";
import { Ticket as TicketIcon, Pause } from "lucide-react";
import { officeOwnerId } from "#shared/office/team";
import { revisionOf } from "#shared/work/revision";
import { ownerReply } from "#shared/work/decision";
import {
  ticketLocked,
  type Ticket,
  type TicketDraft,
  type TicketFile,
} from "#shared/work/tickets";
import {
  remainingDependencies,
  referencingTicket,
  sameProject,
  retainedProject,
} from "#shared/work/dependencies";
import { useMentionText } from "../../../shared/mentions/MentionText";
import { useDraft } from "../../../shared/workspace/drafts";
import {
  Sheet,
  WorkError,
  useWorkAction,
  type WorkProps,
} from "../../../shared/work/WorkUI";
import { DeleteButton } from "../../../ui/DeleteButton";
import { Button } from "../../../ui/Controls";
import { editableFields } from "#shared/work/editableFields";
import { TicketTitle } from "./TicketTitle";
import { TicketDescription } from "./TicketDescription";
import { TicketProperties } from "./TicketProperties";
import { AttachFiles, TicketFiles } from "./TicketFiles";
import { TicketDiscussion } from "./TicketDiscussion";
import { Dependencies } from "./Dependencies";
import { RecoveryNotice } from "./RecoveryNotice";

export interface TicketEditorProps extends Pick<
  WorkProps,
  "assignments" | "locations" | "board" | "onChat" | "Review"
> {
  item: Ticket | TicketDraft | undefined;
  onCreated?: (status: string) => void;
  onClose: () => void;
  onOpenDependency: (ticket: Ticket) => void;
}

export function TicketEditor({
  item: initial,
  onCreated,
  onOpenDependency,
  Review,
  onClose,
  assignments,
  locations,
  board,
  onChat,
}: TicketEditorProps) {
  const { t } = useTranslation();
  const saved = initial && "id" in initial ? initial : undefined;
  const createKey = initial ? "ticket:guide" : "ticket:new";
  const key = saved
    ? (`ticket:${saved.id}:${saved.version}` as const)
    : createKey;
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
  const patch = (change: Partial<typeof stored>) =>
    setDraft({ ...draft, ...change });

  const referencedBy =
    saved && referencingTicket(board.tickets, new Set([saved.id]));
  const disabled = locked || pending || choosing;
  const saveLabel = saved ? t("jobs.save") : t("jobs.create");
  const canSave = !disabled && !invalid && !!draft.title.trim();

  function removeFile(file: TicketFile, staged: boolean) {
    if (staged) {
      patch({
        uploads: draft.uploads?.filter((item) => item.id !== file.id) ?? [],
      });
    } else {
      patch({ removedFiles: [...(draft.removedFiles ?? []), file.id] });
    }
  }

  function save(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const finish =
      event.nativeEvent.submitter?.getAttribute("value") === "done";
    if (!canSave || (finish && waiting.length > 0)) {
      return;
    }
    submit(
      {
        type: "ticket",
        draft: editableFields(finish ? { ...draft, status: "done" } : draft),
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
      <form className="flex min-h-0 flex-col" onSubmit={save}>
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
              <TicketDescription
                draft={draft}
                creating={!saved}
                disabled={disabled}
                locked={locked}
                onChange={patch}
              />
              <TicketFiles
                owner={saved?.id ?? key}
                files={
                  saved?.files?.filter(
                    (file) => !draft.removedFiles?.includes(file.id),
                  ) ?? []
                }
                uploads={draft.uploads ?? []}
                draftKey={key}
                onRemove={disabled ? undefined : removeFile}
              />
              {!locked && (
                <AttachFiles
                  draftKey={key}
                  draft={draft}
                  disabled={disabled}
                  onChoosing={setChoosing}
                  onUploads={(uploads) => patch({ uploads })}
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
            <TicketProperties
              assignments={assignments}
              locations={locations}
              board={board}
              saved={saved}
              draft={draft}
              disabled={disabled}
              waiting={waiting.length > 0}
              onChange={patch}
              onChat={onChat}
              onClose={onClose}
            />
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
                disabled={!canSave}
              >
                {queue && !held ? t("jobs.queue") : saveLabel}
              </Button>
              {saved && mine && draft.status !== "done" && (
                <Button
                  type="submit"
                  value="done"
                  className="h-9"
                  disabled={!canSave || waiting.length > 0}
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
