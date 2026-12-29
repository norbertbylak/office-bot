import type { Mention } from "#shared/office/mentions";
import { Companion, specialistTone } from "../../shared/avatars/Companion";
import {
  specialistIds,
  specialistProfile,
  specialists,
} from "#shared/office/specialists";
import { MentionText } from "../../shared/mentions/MentionText";
import {
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ComponentType,
  type ReactNode,
} from "react";
import type { DesktopAction } from "#shared/chat/desktop";
import { ArrowUpRight, LoaderCircle, ShieldCheck } from "lucide-react";
import { useTranslation } from "react-i18next";
import { visibleInProject } from "#shared/work/tickets";
import { retryMode, type ChatView, type Turn } from "#shared/chat/conversation";
import { RetryMessage } from "./transcript/RetryMessage";
import { defaultProvider } from "#shared/chat/providers";
import { AccessCard } from "./transcript/AccessCard";
import {
  type AccessRequest,
  type Locations,
} from "#shared/workspace/locations";
import { providerDetails } from "../../shared/providers/providerDetails";
import type { ReviewEntryProps } from "../../shared/workspace/ReviewEntry";
import { indexChatWork, type ChatWorkIndex } from "./attachments/chatWork";
import {
  ChatResults,
  TicketChips,
  type ChatWork,
} from "./attachments/ChatTickets";
import { ReplyNavigation } from "../../shared/markdown/ReplyLink";
import { MarkdownReply } from "../../shared/markdown/MarkdownReply";
import { TurnActivity } from "./transcript/TurnActivity";
import { ConversationMark } from "./transcript/ConversationMark";
import { ModelPicker, type ModelPickerProps } from "./composer/ModelPicker";
import { ChatFiles } from "./attachments/ChatFiles";
import { ProjectComposer, type DraftHandle } from "./composer/ProjectComposer";
import { ProjectPicker } from "../../shared/workspace/ProjectPicker";

interface ProjectChatProps extends ModelPickerProps {
  suggestHires: boolean;
  onOpenFile: (path: string) => void;
  renderAction: (action: DesktopAction, thread: string) => ReactNode;
  Review: ComponentType<ReviewEntryProps>;
  work: ChatWork;
  avatarIndex: number;
  view: ChatView | undefined;
  failed: boolean;
  onResume: (locations: Locations) => void;
  project: string;

  locations: Locations;
  requests: AccessRequest[];
  onLocationChange: (locations: Locations) => void;
}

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
function Exchange({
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
          flowId={turn.steps.findLast((step) => step.flowId)?.flowId}
          updatedTicketIds={
            turn.steps.some((step) => step.updatedTicketIds)
              ? [
                  ...new Set(
                    turn.steps.flatMap((step) => step.updatedTicketIds ?? []),
                  ),
                ]
              : undefined
          }
          addedAgentIds={
            turn.steps.find((step) => step.kind === "teamAdded")?.addedAgentIds
          }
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

export function ProjectChat({
  suggestHires,
  onOpenFile,
  renderAction,
  Review,
  work,
  view,
  avatarIndex,
  failed,
  onResume,
  project,
  agent,
  providers,
  onSelectModel,
  locations,
  requests,
  onLocationChange,
}: ProjectChatProps) {
  const { t } = useTranslation();
  const composer = useRef<DraftHandle>(null);
  const appendToDraft = useCallback(
    (notes: string[]) => composer.current?.append(notes) ?? false,
    [],
  );
  const index = useMemo(() => indexChatWork(work.board), [work.board]);
  const navigation = useMemo(
    () => ({
      openFile: onOpenFile,
      findTicket: index.ticket,
      openTicket: work.onTicket,
    }),
    [onOpenFile, index, work.onTicket],
  );
  const [error, setError] = useState(false);
  const address = {
    project,
    agentId: agent.id,
    ...(view && { thread: view.thread }),
  };
  const provider = agent.provider ?? defaultProvider;
  const last = view?.turns.at(-1);
  const log = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    // The reversed log ends at zero. Follow a new send only once, so reading
    // older messages remains possible while the same reply is streaming.
    if (last?.manual && log.current) {
      log.current.scrollTop = 0;
    }
  }, [last?.id, last?.manual]);

  const desktopAction = last?.steps.find(
    (step) => step.desktopAction,
  )?.desktopAction;
  const active = view?.turns.find((turn) => turn.status === "running");
  const pending = requests.find((request) => request.thread === view?.thread);
  const target = work.assignments.find(
    ({ agent }) => agent.id === pending?.targetId,
  );
  const projectPicker = (
    <ProjectPicker
      compact={Boolean(last)}
      address={address}
      locations={locations}
      name={agent.name}
      busy={Boolean(active)}
      onChange={onLocationChange}
    />
  );
  async function send(
    text: string,
    id: string,
    fileIds: string[],
    ticketIds: number[] = [],
    mentions?: Mention[],
  ) {
    if (!view) {
      return;
    }
    try {
      setError(false);
      await window.officeBot.sendMessage({
        ...address,
        thread: view.thread,
        id,
        text,
        fileIds,
        ticketIds,
        mentions,
      });
    } catch (error) {
      setError(true);
      throw error;
    }
  }

  return (
    <section className="flex h-full min-h-0 flex-col">
      {view?.turns.length ? (
        <div
          key={"log:" + view.thread}
          ref={log}
          role="log"
          className="flex min-h-0 flex-1 flex-col-reverse overflow-y-auto"
        >
          <div className="space-y-5 px-4 py-4 text-sm leading-relaxed">
            <ReplyNavigation.Provider value={navigation}>
              {view.turns.map((turn) => (
                <Exchange
                  action={
                    turn === last &&
                    turn.status === "complete" &&
                    desktopAction &&
                    renderAction(desktopAction, view.thread)
                  }
                  access={
                    pending && pending.turnId === turn.id && target ? (
                      <AccessCard
                        key={pending.id}
                        request={pending}
                        name={target.agent.name}
                        onChange={onResume}
                      />
                    ) : null
                  }
                  review={
                    turn.review && (
                      <Review
                        address={{
                          agentId: agent.id,
                          project: turn.project,
                          thread: view.thread,
                        }}
                        agentName={agent.name}
                        avatarIndex={avatarIndex}
                        summary={turn.review}
                        turnId={turn.id}
                        title={
                          turn.text ||
                          index.attached(turn.ticketIds ?? [])[0]?.title ||
                          ""
                        }
                        onDraft={appendToDraft}
                      />
                    )
                  }
                  index={index}
                  work={work}
                  key={turn.id}
                  turn={turn}
                  avatarIndex={avatarIndex}
                  agentName={agent.name}
                />
              ))}
            </ReplyNavigation.Provider>
          </div>
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center-safe gap-1 overflow-y-auto p-4 text-center">
          {agent.specialist || suggestHires ? (
            <Companion
              avatarIndex={avatarIndex}
              className={`mb-1 size-20 ${agent.specialist ? specialistTone[agent.specialist] : ""}`}
            />
          ) : (
            <ConversationMark />
          )}
          <h2 className="font-medium">
            {t("station.chatWith", { name: agent.name })}
          </h2>
          {view && suggestHires && (
            <div className="mt-4 w-full max-w-80 space-y-2 text-left">
              <p className="mb-2 text-center text-xs text-muted">
                {t("hire.discover")}
              </p>
              {specialistIds.slice(0, 3).map((id) => (
                <button
                  type="button"
                  key={id}
                  className={`${specialistTone[id]} flex w-full items-center gap-3 rounded-2xl border border-line/60 bg-raised/60 px-3 py-2.5 text-left text-[13px] transition-colors hover:border-tint/40 hover:bg-tint/10`}
                  onClick={() =>
                    appendToDraft([
                      t("hire.ask", { role: specialists[id].jobTitle }),
                    ])
                  }
                >
                  <Companion
                    avatarIndex={specialistProfile(id).avatarIndex}
                    className="size-9 shrink-0"
                  />
                  <span className="flex-1">
                    {t(`specialists.${id}.hint`)}
                    <span className="mt-0.5 block text-xs text-muted">
                      {specialists[id].jobTitle}
                    </span>
                  </span>
                  <ArrowUpRight size={15} className="shrink-0 text-muted" />
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      {view && last && retryMode(last) && (
        <RetryMessage
          key={last.id}
          turn={last}
          address={{ ...address, thread: view.thread }}
          provider={provider}
        />
      )}
      {(error || failed) && (
        <p role="alert" className="px-4 py-2 text-sm">
          {t("live.storageError")}
        </p>
      )}
      {view?.projectUnavailable && (
        <p role="status" className="px-4 py-2 text-sm text-muted">
          {t("access.missing")}
        </p>
      )}
      {view && !last && (
        <div className="mx-3 mb-1 min-w-0">{projectPicker}</div>
      )}
      {view && (
        <ProjectComposer
          ref={composer}
          key={view.thread}
          thread={view.thread}
          recipientName={agent.name}
          files={view.draftFiles}
          tickets={work.board?.tickets.filter((ticket) =>
            visibleInProject(ticket, project),
          )}
          onChooseFiles={async () => {
            await window.officeBot.chooseFiles({
              ...address,
              thread: view.thread,
            });
          }}
          onRemoveFile={(id) =>
            window.officeBot.removeFile({ ...address, thread: view.thread }, id)
          }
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
          onStop={() => {
            if (active) {
              void window.officeBot
                .stop({ ...address, project: active.project }, active.id)
                .catch(() => setError(true));
            }
          }}
        />
      )}
    </section>
  );
}
