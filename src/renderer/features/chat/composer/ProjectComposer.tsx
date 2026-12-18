import { ArrowUp, AudioLines, FileText, X, Mic, Square } from "lucide-react";
import {
  useState,
  useRef,
  useImperativeHandle,
  type Ref,
  type ReactNode,
} from "react";
import { useTranslation } from "react-i18next";
import { chatLimits, type ChatFile } from "#shared/chat/conversation";
import type { Ticket } from "#shared/work/tickets";
import { TicketChips, TicketPicker } from "../attachments/ChatTickets";
import type { ChatDraft } from "#shared/workspace/drafts";
import { useDraft } from "../../../shared/workspace/drafts";
import {
  emptyChat,
  draftMessage,
  appendNotes,
} from "../../../shared/workspace/chatDraft";
import { Hint } from "../../../ui/Hint";
import { AttachmentMenu } from "./AttachmentMenu";
import { ChatFiles } from "../attachments/ChatFiles";
import { IconButton } from "../../../ui/Controls";
import { MentionInput } from "../../../shared/mentions/MentionInput";
import { useMentionText } from "../../../shared/mentions/MentionText";
import { trimmedMentions, type Mention } from "#shared/office/mentions";

export interface DraftHandle {
  append(notes: string[]): boolean;
}

interface ProjectComposerProps {
  ref?: Ref<DraftHandle>;
  recipientName: string;
  modelPicker: ReactNode;
  projectPicker?: ReactNode;
  files: ChatFile[];
  tickets?: Ticket[] | undefined;
  onChooseFiles: () => Promise<void>;
  onRemoveFile: (id: string) => Promise<void>;
  thread: string;
  busy: boolean;
  onSend: (
    text: string,
    id: string,
    fileIds: string[],
    ticketIds?: number[],
    mentions?: Mention[],
  ) => Promise<void>;
  onStop: () => void;
}

export function ProjectComposer({
  ref,
  thread,
  busy,
  recipientName,
  modelPicker,
  projectPicker,
  files,
  tickets,
  onChooseFiles,
  onRemoveFile,
  onSend,
  onStop,
}: ProjectComposerProps) {
  const { t } = useTranslation();
  const {
    value: saved,
    change,
    discard,
  } = useDraft(`chat:${thread}`, emptyChat);
  const value = { ...saved, ...useMentionText(saved.text, saved.mentions) };
  const { text: draft, references } = value;
  const picked = value.tickets.filter((id) =>
    tickets?.some((item) => item.id === id),
  );
  const [choosing, setChoosing] = useState(false);
  function patch(fields: Partial<ChatDraft>) {
    const next = { ...value, ...fields };
    if (!next.text && !next.tickets.length && !next.references.length) {
      discard();
    } else {
      change(next);
    }
  }
  function pick(tickets: number[]) {
    patch({ tickets });
  }
  const input = useRef<HTMLTextAreaElement>(null);
  const [editingFiles, setEditingFiles] = useState(false);
  const [fileError, setFileError] = useState(false);
  async function editFiles(action: () => Promise<void>) {
    setEditingFiles(true);
    setFileError(false);
    try {
      await action();
    } catch {
      setFileError(true);
    } finally {
      setEditingFiles(false);
    }
  }
  const message = draftMessage(value);
  const canSend = Boolean(message || files.length || picked.length);
  const request = useRef({ key: "", id: "" });
  function updateDraft(text: string, mentions = value.mentions) {
    patch({ text, mentions });
  }
  const [sending, setSending] = useState(false);
  const locked = useRef(false);
  useImperativeHandle(ref, () => ({
    append(notes) {
      const next = appendNotes(draft, notes);
      if (
        locked.current ||
        draftMessage({ ...value, text: next }).length > chatLimits.message
      ) {
        return false;
      }
      updateDraft(next);
      requestAnimationFrame(() => {
        input.current?.focus();
        input.current?.setSelectionRange(next.length, next.length);
      });

      return true;
    },
  }));

  async function send() {
    if (
      busy ||
      editingFiles ||
      locked.current ||
      !canSend ||
      message.length > chatLimits.message
    ) {
      return;
    }
    locked.current = true;
    setSending(true);
    try {
      const fileIds = files.map((file) => file.id);
      const mentions = trimmedMentions(draft, value.mentions);
      const key = JSON.stringify([message, fileIds, picked, mentions]);
      if (request.current.key !== key) {
        request.current = { key, id: crypto.randomUUID() };
      }
      if (mentions?.length) {
        await onSend(message, request.current.id, fileIds, picked, mentions);
      } else if (picked.length) {
        await onSend(message, request.current.id, fileIds, picked);
      } else {
        await onSend(message, request.current.id, fileIds);
      }
      discard();
      request.current = { key: "", id: "" };

      setFileError(false);
      input.current?.focus();
    } finally {
      locked.current = false;
      setSending(false);
    }
  }

  return (
    <form
      className="mx-3 mb-3 flex shrink-0 flex-col gap-3 rounded-[22px] border border-white/[0.065] bg-composer p-2 text-white"
      onSubmit={(event) => {
        event.preventDefault();
        void send().catch(() => undefined);
      }}
    >
      {choosing && tickets && (
        <TicketPicker
          tickets={tickets.filter((item) => !picked.includes(item.id))}
          onClose={() => setChoosing(false)}
          onChoose={(id) => {
            pick([...picked, id]);
            setChoosing(false);
            input.current?.focus();
          }}
        />
      )}
      {tickets && (
        <TicketChips
          items={tickets.filter((item) => picked.includes(item.id))}
          onRemove={(id) => {
            if (!sending) {
              pick(picked.filter((value) => value !== id));
            }
          }}
        />
      )}
      {references.length > 0 && (
        <div className="flex max-h-24 flex-wrap gap-1 overflow-y-auto scrollbar-none">
          {references.map((path) => (
            <span
              key={path}
              title={path}
              className="flex max-w-full items-center gap-1.5 rounded-xl border border-line bg-panel/70 px-2 py-1 text-xs"
            >
              <FileText size={14} className="shrink-0 text-accent" />
              <span className="truncate">{path}</span>
              <IconButton
                className="size-5"
                disabled={sending}
                label={t("files.removeReference", { path })}
                onClick={() =>
                  patch({
                    references: references.filter((item) => item !== path),
                  })
                }
              >
                <X />
              </IconButton>
            </span>
          ))}
        </div>
      )}
      {files.length > 0 && (
        <ChatFiles
          files={files}
          disabled={sending || editingFiles}
          onRemove={(id) => void editFiles(() => onRemoveFile(id))}
        />
      )}
      {fileError && (
        <p role="alert" className="px-1 text-xs text-muted">
          {t("desk.fileError")}
        </p>
      )}
      <MentionInput
        chat
        mentions={value.mentions}
        inputRef={input}
        label={t("live.message")}
        placeholder={t("desk.workWith", { recipientName })}
        maxLength={Math.max(
          0,
          chatLimits.message -
            (references.length
              ? draftMessage({ ...value, text: "" }).length + 2
              : 0),
        )}
        value={draft}
        disabled={sending}
        className="block field-sizing-content min-h-9 max-h-36 w-full resize-none bg-transparent px-1 pt-1.5 text-[15px] leading-5 placeholder:text-white/40 focus-visible:outline-none"
        onChange={updateDraft}
      />
      <div className="flex items-center gap-1">
        <AttachmentMenu
          disabled={sending || editingFiles}
          onTicket={
            tickets && picked.length < chatLimits.attachedTickets
              ? () => setChoosing(true)
              : undefined
          }
          onFile={() => void editFiles(onChooseFiles)}
        />
        {projectPicker}
        {modelPicker}
        <Hint label={t("desk.dictationUnavailable")}>
          <button
            type="button"
            aria-disabled="true"
            aria-label={t("desk.dictationUnavailable")}
            className="grid size-8 shrink-0 place-items-center rounded-full"
          >
            <Mic size={16} />
          </button>
        </Hint>
        {busy && (
          <IconButton filled label={t("live.stop")} onClick={onStop}>
            <Square />
          </IconButton>
        )}
        {!busy && canSend && (
          <IconButton
            type="submit"
            filled
            label={t("desk.send")}
            disabled={
              sending || editingFiles || message.length > chatLimits.message
            }
          >
            <ArrowUp />
          </IconButton>
        )}
        {!busy && !canSend && (
          <Hint label={t("desk.voiceUnavailable")}>
            <button
              type="button"
              aria-disabled="true"
              aria-label={t("desk.voiceUnavailable")}
              className="grid size-8 shrink-0 place-items-center rounded-full bg-white text-black"
            >
              <AudioLines size={17} strokeWidth={2.5} />
            </button>
          </Hint>
        )}
      </div>
    </form>
  );
}
