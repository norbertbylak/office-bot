import {
  useLayoutEffect,
  useMemo,
  useRef,
  type ReactNode,
  type ComponentType,
} from "react";
import type { ChatView } from "#shared/chat/conversation";
import type { DesktopAction } from "#shared/chat/desktop";
import type { Agent } from "#shared/office/team";
import type { AccessRequest, Locations } from "#shared/workspace/locations";
import { ReplyNavigation } from "../../../shared/markdown/ReplyLink";
import type { ReviewEntryProps } from "../../../shared/workspace/ReviewEntry";
import type { ChatWork } from "../attachments/ChatTickets";
import { indexChatWork } from "../attachments/chatWork";
import { AccessCard } from "./AccessCard";
import { Exchange } from "./Exchange";

export interface ChatLogProps {
  view: ChatView;
  agent: Agent;
  avatarIndex: number;
  work: ChatWork;
  requests: AccessRequest[];
  Review: ComponentType<ReviewEntryProps>;
  renderAction: (action: DesktopAction, thread: string) => ReactNode;
  onOpenFile: (path: string) => void;
  onLocationChange: (locations: Locations) => void;
  onDraft: ReviewEntryProps["onDraft"];
}

export function ChatLog({
  view,
  agent,
  avatarIndex,
  work,
  requests,
  Review,
  renderAction,
  onOpenFile,
  onLocationChange,
  onDraft,
}: ChatLogProps) {
  const index = useMemo(() => indexChatWork(work.board), [work.board]);
  const navigation = useMemo(
    () => ({
      openFile: onOpenFile,
      findTicket: index.ticket,
      openTicket: work.onTicket,
    }),
    [onOpenFile, index, work.onTicket],
  );

  const last = view.turns.at(-1);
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

  const pending = requests.find((request) => request.thread === view.thread);
  const target = work.assignments.find(
    ({ agent }) => agent.id === pending?.targetId,
  );

  return (
    <div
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
                    onChange={onLocationChange}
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
                    onDraft={onDraft}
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
  );
}
