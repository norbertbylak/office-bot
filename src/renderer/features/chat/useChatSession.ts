import { useCallback, useState, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { emptyChat } from "../../shared/workspace/chatDraft";
import { chatTopic } from "#shared/workspace/bridge";
import type { ChatAddress, ThreadAddress } from "#shared/workspace/locations";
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
  const hasDraft = useSyncExternalStore(drafts.subscribe, () =>
    Boolean(view && drafts.read(`chat:${view.thread}`)),
  );
  const canCreate =
    !creating &&
    Boolean(view && (view.turns.length || view.draftFiles.length || hasDraft));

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

  return {
    view,
    failed:
      failed ||
      (creationError?.project === project && creationError.agentId === agentId),
    selectThread({ agentId, thread }: ThreadAddress) {
      setThreads((current) => ({ ...current, [agentId]: thread }));
    },
    newChat,
    canCreate,
  };
}
