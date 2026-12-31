import { useCallback, useState, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { chatLimits } from "#shared/chat/conversation";
import { chatTopic } from "#shared/workspace/bridge";
import type { ChatAddress, ThreadAddress } from "#shared/workspace/locations";
import {
  emptyChat,
  draftMessage,
  appendNotes,
} from "../../shared/workspace/chatDraft";
import { useDraftStore } from "../../shared/workspace/drafts";
import { useWorkspaceQuery } from "../../shared/workspace/useWorkspaceQuery";

export function useChatSession(project: string, agentId: string) {
  const { t } = useTranslation();
  const drafts = useDraftStore();
  const [threads, setThreads] = useState<Record<string, string>>({});
  const [creating, setCreating] = useState(false);
  const [creationError, setCreationError] = useState<ChatAddress>();
  const selected = threads[agentId];
  const read = useCallback(async () => {
    const view = await window.officeBot.chat(agentId, selected);
    // Only the first thread created for a specialist carries this suggestion.
    const key = `chat:${view.thread}` as const;
    if (view.firstTask && !drafts.read(key)) {
      drafts.write(key, {
        ...emptyChat(),
        text: t(`specialists.${view.firstTask}.task`),
      });
    }
    return view;
  }, [agentId, selected, drafts, t]);
  const { data: view, failed } = useWorkspaceQuery(chatTopic(agentId), read);
  const hasContent = useSyncExternalStore(drafts.subscribe, () =>
    Boolean(
      view &&
      (view.turns.length ||
        view.draftFiles.length ||
        drafts.read(`chat:${view.thread}`)),
    ),
  );
  const canCreate = !creating && hasContent;
  const unavailable =
    failed ||
    (creationError?.project === project && creationError.agentId === agentId);

  async function newChat() {
    if (!canCreate) return;
    setCreating(true);
    setCreationError(undefined);
    try {
      const thread = await window.officeBot.newChat({ project, agentId });
      setThreads((current) =>
        current[agentId] === selected
          ? { ...current, [agentId]: thread }
          : current,
      );
    } catch {
      setCreationError({ project, agentId });
    } finally {
      setCreating(false);
    }
  }

  function insertIntoChat(content: { reference: string } | { text: string }) {
    if (!view || unavailable) {
      return false;
    }
    const key = `chat:${view.thread}` as const;
    const current = drafts.read(key) ?? emptyChat();
    const next =
      "reference" in content
        ? {
            ...current,
            references: [
              ...new Set([...current.references, content.reference]),
            ],
          }
        : { ...current, text: appendNotes(current.text, [content.text]) };
    if (draftMessage(next).length > chatLimits.message) {
      return false;
    }
    drafts.write(key, next);

    return true;
  }

  return {
    view,
    project: view?.project ?? project,
    failed: unavailable,
    insertIntoChat,
    selectThread({ agentId, thread }: ThreadAddress) {
      setThreads((current) => ({ ...current, [agentId]: thread }));
    },
    newChat,
    canCreate,
  };
}
