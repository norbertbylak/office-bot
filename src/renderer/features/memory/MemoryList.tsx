import { MarkdownReply } from "../../shared/markdown/MarkdownReply";
import { Pencil, Trash2 } from "lucide-react";
import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import { chatLimits } from "#shared/chat/conversation";
import type { Memory } from "#shared/chat/memory";
import type { ChatAddress } from "#shared/workspace/locations";
import { useWorkspaceQuery } from "../../shared/workspace/useWorkspaceQuery";
import { Button, IconButton } from "../../ui/Controls";

interface MemoryRowProps {
  memory: Memory;
  onSave: (id: number, text: string | null) => Promise<void>;
}

function MemoryRow({ memory, onSave }: MemoryRowProps) {
  const { t } = useTranslation();
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(memory.text);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  async function save(value: string | null) {
    setBusy(true);
    setError(false);
    try {
      await onSave(memory.id, value);
      setEditing(false);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <li className="space-y-2 py-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs text-accent">{t(`live.${memory.scope}`)}</span>
        {!editing && (
          <IconButton
            label={t("live.edit")}
            onClick={() => {
              setText(memory.text);
              setEditing(true);
            }}
          >
            <Pencil />
          </IconButton>
        )}
      </div>
      {editing ? (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void save(text);
          }}
          className="space-y-2"
        >
          <textarea
            aria-label={t("live.fact")}
            maxLength={chatLimits.memory}
            required
            value={text}
            onChange={(event) => setText(event.target.value)}
            className="min-h-16 w-full rounded-lg border border-line bg-raised p-2 text-sm"
          />
          <div className="flex items-center gap-2">
            <IconButton
              label={t("live.forget")}
              disabled={busy}
              onClick={() => void save(null)}
            >
              <Trash2 />
            </IconButton>
            <Button
              className="ml-auto"
              disabled={busy}
              onClick={() => setEditing(false)}
            >
              {t("station.cancel")}
            </Button>
            <Button
              type="submit"
              tone="primary"
              disabled={busy || !text.trim()}
            >
              {t("station.save")}
            </Button>
          </div>
        </form>
      ) : (
        <MarkdownReply text={memory.text} />
      )}
      <details className="text-xs text-muted">
        <summary className="cursor-pointer">{t("live.source")}</summary>
        <blockquote className="mt-2 border-l border-line pl-3 whitespace-pre-wrap wrap-anywhere">
          {memory.source}
        </blockquote>
      </details>
      {error && <p role="alert">{t("live.storageError")}</p>}
    </li>
  );
}

export function MemoryList({ address }: { address: ChatAddress }) {
  const { t } = useTranslation();
  const { project, agentId, thread } = address;
  const read = useCallback(
    () =>
      window.officeBot.memories({
        project,
        agentId,
        ...(thread && { thread }),
      }),
    [project, agentId, thread],
  );
  const { data: memories, failed } = useWorkspaceQuery("memory", read);
  if (failed) {
    return <p role="alert">{t("live.storageError")}</p>;
  }
  if (!memories) {
    return <p role="status">{t("live.loading")}</p>;
  }

  return memories.length ? (
    <ul className="my-3 divide-y divide-line overflow-y-auto">
      {memories.map((memory) => (
        <MemoryRow
          key={memory.id}
          memory={memory}
          onSave={(id, text) =>
            window.officeBot.updateMemory(address, id, text)
          }
        />
      ))}
    </ul>
  ) : (
    <p className="my-5 leading-relaxed text-muted">{t("live.emptyMemory")}</p>
  );
}
