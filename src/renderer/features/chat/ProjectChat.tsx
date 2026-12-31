import { useCallback, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { retryMode, type ChatView } from "#shared/chat/conversation";
import { defaultProvider } from "#shared/chat/providers";
import { visibleInProject } from "#shared/work/tickets";
import type { Locations } from "#shared/workspace/locations";
import { ProjectPicker } from "../../shared/workspace/ProjectPicker";
import { ModelPicker, type ModelPickerProps } from "./composer/ModelPicker";
import {
  ProjectComposer,
  type DraftHandle,
  type OutgoingMessage,
} from "./composer/ProjectComposer";
import { ChatLog, type ChatLogProps } from "./transcript/ChatLog";
import { ChatWelcome } from "./transcript/ChatWelcome";
import { RetryMessage } from "./transcript/RetryMessage";

interface ProjectChatProps
  extends ModelPickerProps, Omit<ChatLogProps, "view" | "onDraft"> {
  view: ChatView | undefined;
  suggestHires: boolean;
  failed: boolean;
  locations: Locations;
}

export function ProjectChat({
  suggestHires,
  view,
  failed,
  agent,
  providers,
  onSelectModel,
  locations,
  ...log
}: ProjectChatProps) {
  const { t } = useTranslation();
  const composer = useRef<DraftHandle>(null);
  const appendToDraft = useCallback(
    (notes: string[]) => composer.current?.append(notes) ?? false,
    [],
  );

  const [error, setError] = useState(false);
  const warning = (error || failed) && (
    <p role="alert" className="px-4 py-2 text-sm">
      {t("live.storageError")}
    </p>
  );
  const welcome = (
    <ChatWelcome
      agent={agent}
      avatarIndex={log.avatarIndex}
      suggestHires={!!view && suggestHires}
      onSuggest={(text) => appendToDraft([text])}
    />
  );
  if (!view) {
    return (
      <section className="flex h-full min-h-0 flex-col">
        {welcome}
        {warning}
      </section>
    );
  }
  const { thread, project, turns } = view;
  const address = { project, agentId: agent.id, thread };
  const last = turns.at(-1);
  const active = turns.find((turn) => turn.status === "running");
  const provider = agent.provider ?? defaultProvider;
  const projectPicker = (
    <ProjectPicker
      compact={Boolean(last)}
      address={address}
      locations={locations}
      name={agent.name}
      busy={Boolean(active)}
      onChange={log.onLocationChange}
    />
  );

  async function send(message: OutgoingMessage) {
    setError(false);
    try {
      await window.officeBot.sendMessage({ ...address, ...message });
    } catch (error) {
      setError(true);
      throw error;
    }
  }

  function stop() {
    if (active) {
      void window.officeBot
        .stop({ ...address, project: active.project }, active.id)
        .catch(() => setError(true));
    }
  }

  return (
    <section className="flex h-full min-h-0 flex-col">
      {last ? (
        <ChatLog {...log} view={view} agent={agent} onDraft={appendToDraft} />
      ) : (
        welcome
      )}
      {last && retryMode(last) && (
        <RetryMessage
          key={last.id}
          turn={last}
          address={address}
          provider={provider}
        />
      )}
      {warning}
      {view.projectUnavailable && (
        <p role="status" className="px-4 py-2 text-sm text-muted">
          {t("access.missing")}
        </p>
      )}
      {!last && <div className="mx-3 mb-1 min-w-0">{projectPicker}</div>}
      <ProjectComposer
        ref={composer}
        thread={thread}
        recipientName={agent.name}
        files={view.draftFiles}
        tickets={log.work.board?.tickets.filter((ticket) =>
          visibleInProject(ticket, project),
        )}
        onChooseFiles={async () => {
          await window.officeBot.chooseFiles(address);
        }}
        onRemoveFile={(id) => window.officeBot.removeFile(address, id)}
        projectPicker={last && projectPicker}
        modelPicker={
          <ModelPicker
            agent={agent}
            providers={providers}
            onSelectModel={onSelectModel}
          />
        }
        busy={Boolean(active)}
        onSend={send}
        onStop={stop}
      />
    </section>
  );
}
