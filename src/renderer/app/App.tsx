import { MentionOffice } from "../shared/mentions/MentionText";
import { SharedFilePreview } from "../shared/files/PreviewContents";
import { ReplyNavigation } from "../shared/markdown/ReplyLink";
import { DesktopActionCard } from "./DesktopActionCard";
import { Tooltip } from "radix-ui";
import { useState, useEffect, useCallback } from "react";
import { useTranslation } from "react-i18next";
import {
  AgentAccess,
  ProjectSettings,
} from "../features/workspaces/ProjectSettings";
import { FolderLock, Settings } from "lucide-react";
import { hasResult, type FirstStep } from "#shared/office/progress";
import { mira, officeManager, type OfficeCommand } from "#shared/office/team";
import {
  assignedToMe,
  type Ticket,
  type TicketDraft,
} from "#shared/work/tickets";
import type { Workspace } from "#shared/workspace/bridge";
import { privateSpace, type ThreadAddress } from "#shared/workspace/locations";
import { useProviders } from "../shared/providers/useProviders";
import { useChatSession } from "../features/chat/useChatSession";
import { MemoryList } from "../features/memory/MemoryList";
import { ReviewButton } from "../features/review/ReviewButton";
import { ProjectChat } from "../features/chat/ProjectChat";
import { useWorkspaceQuery } from "../shared/workspace/useWorkspaceQuery";
import { AgentProfileDialog } from "../features/team/AgentProfileDialog";
import { IconButton } from "../ui/Controls";
import { WorkspaceRail, type WorkspacePage } from "./navigation/WorkspaceRail";
import { Workflows } from "../features/workflow/Workflows";
import { FilesPage } from "../features/files/FilesPage";
import { AssignmentNotice } from "../features/tickets/AssignmentNotice";
import { Tickets } from "../features/tickets/Tickets";
import { TicketEditor } from "../features/tickets/editor/TicketEditor";
import {
  createDraftStore,
  DraftContext,
  useDraftStore,
} from "../shared/workspace/drafts";
import {
  emptyChat,
  draftMessage,
  appendNotes,
} from "../shared/workspace/chatDraft";
import { chatLimits } from "#shared/chat/conversation";
import { useProgress } from "../features/progress/useProgress";
import { LiveOffice } from "./LiveOffice";
import { TeamPanel } from "../features/team/TeamPanel";
import { WorkspaceLayout } from "../ui/WorkspaceLayout";
import { ActionPanel } from "./ActionPanel";

function readRequests() {
  return window.officeBot.accessRequests();
}

function readBoard() {
  return window.officeBot.workBoard();
}

interface AppProps {
  initial: Workspace;
}

export function App({ initial }: AppProps) {
  const [failed, setFailed] = useState(false);
  const [drafts] = useState(() =>
    createDraftStore(initial.drafts, () => setFailed(true)),
  );

  return (
    <DraftContext.Provider value={drafts}>
      <Tooltip.Provider delayDuration={350}>
        <WorkspaceView initial={initial} draftError={failed} />
      </Tooltip.Provider>
    </DraftContext.Provider>
  );
}

function WorkspaceView({
  initial,
  draftError,
}: AppProps & { draftError: boolean }) {
  const { t } = useTranslation();

  const { data: requests = [] } = useWorkspaceQuery("requests", readRequests);
  const [showProjects, setShowProjects] = useState(false);
  const board = useWorkspaceQuery("board", readBoard);
  const [ticket, setTicket] = useState<Ticket | TicketDraft>();
  const providers = useProviders();
  const [directory, setDirectory] = useState(initial.directory);
  const [office, setOffice] = useState(initial.office);
  const [locations, setLocations] = useState(initial.locations);
  const [workspaceError, setWorkspaceError] = useState(false);

  const drafts = useDraftStore();

  useEffect(
    () =>
      window.officeBot.onChange("team", () => {
        void window.officeBot
          .office()
          .then(setOffice)
          .catch(() => setWorkspaceError(true));
      }),
    [],
  );

  async function dispatchOffice(command: OfficeCommand) {
    try {
      const next = await window.officeBot.changeOffice(command);
      setOffice(next);
      setWorkspaceError(false);
      if (command.type === "addAgent" && command.agent.specialist) {
        setRecipientId(command.agent.id);
        setSection("chat");
      }

      return true;
    } catch {
      setWorkspaceError(true);

      return false;
    }
  }

  const [page, setPage] = useState<WorkspacePage>("office");
  const [fileRequest, setFileRequest] = useState<{
    path: string;
    id: number;
  }>();
  const openSharedFile = useCallback((path: string) => {
    setFileRequest((previous) => ({ path, id: (previous?.id ?? 0) + 1 }));
    setTicket(undefined);
    setPage("files");
  }, []);
  const [section, setSection] = useState("chat");

  const [teamFilter, setTeamFilter] = useState<string>();
  const manager = officeManager(office.assignments);
  const [recipientId, setRecipientId] = useState(manager.id);
  const recipient = office.assignments.find(
    ({ agent }) => agent.id === recipientId,
  )!;
  const defaultProject =
    locations.selected[recipientId] ?? privateSpace(recipientId);
  const chat = useChatSession(defaultProject, recipientId);
  const project = chat.view?.project ?? defaultProject;

  const { progress, failed: progressError } = useProgress(
    section === "chat" && !chat.failed ? chat.view : undefined,
    board.data?.tickets,
  );

  async function removeAgent(id: string) {
    const result = await window.officeBot.removeAgent(id);
    if (typeof result === "string") {
      return result;
    }
    setTeamFilter(undefined);
    if (recipientId === id) {
      setRecipientId(manager.id);
    }
    setTicket(undefined);
    setOffice(result.office);
    setLocations(result.locations);

    return "removed" as const;
  }

  function openChat(id: string) {
    if (!office.assignments.some(({ agent }) => agent.id === id)) {
      return;
    }
    setRecipientId(id);
    setSection("chat");
  }

  function showSection(next: string) {
    if (next === "chat" && section === "team" && teamFilter) {
      openChat(teamFilter);
    } else {
      if (next === "team") {
        setTeamFilter(undefined);
      }
      setSection(next);
    }
  }

  function showChat(address: ThreadAddress) {
    chat.selectThread(address);
    openChat(address.agentId);
  }

  function startGuide(step: FirstStep) {
    if (step === "chat") {
      plan(manager.id, t("perks.hello"));
    }
    if (step === "delegate") {
      setTicket({
        title: t("perks.task"),
        description: t("perks.description"),
        agentId:
          office.assignments.find((a) => a.agent.id !== manager.id)?.agent.id ??
          manager.id,
        status: "todo",
      });
    }
    if (step === "result") {
      const result = board.data?.tickets.find(hasResult);
      if (result?.chat) {
        showChat(result.chat);
      } else {
        const current = board.data?.tickets.find(
          (item) => item.chat && !item.approval,
        );
        if (current) {
          setTicket(current);
        } else {
          setPage("tickets");
        }
      }
    }
  }

  function plan(
    agentId: string,
    prompt: string = t(page === "workflow" ? "jobs.askFlow" : "jobs.askTask"),
  ) {
    const project = locations.selected[agentId] ?? privateSpace(agentId);
    void window.officeBot
      .newChat({ agentId, project })
      .then((thread) => {
        drafts.write(`chat:${thread}`, { ...emptyChat(), text: prompt });
        showChat({ agentId, project, thread });
      })
      .catch(() => setWorkspaceError(true));
  }
  function insertIntoChat(content: { reference: string } | { text: string }) {
    if (!chat.view || chat.failed) {
      return false;
    }
    const key = `chat:${chat.view.thread}` as const;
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
    setSection("chat");

    return true;
  }
  const workProps = {
    Review: ReviewButton,
    assignments: office.assignments,
    locations,
    manager: manager.name,
    onChat: showChat,
    onPlan: () => plan(manager.id),
  };
  const waiting = requests.find(
    (request) => section !== "chat" || request.thread !== chat.view?.thread,
  );
  const waitingAgent = office.assignments.find(
    ({ agent }) => agent.id === waiting?.targetId,
  );
  const actions = (
    <ActionPanel
      notice={
        waiting &&
        waitingAgent && (
          <button
            type="button"
            className="mx-3 mt-2 flex items-center gap-2 rounded-xl bg-accent/10 px-3 py-2 text-left text-xs text-accent hover:bg-accent/20"
            onClick={() => showChat(waiting)}
          >
            <FolderLock size={15} />
            {waiting.operation === "officeAction" ||
            waiting.operation === "deleteTickets"
              ? t(`access.${waiting.operation}`)
              : t("access.request", { name: waitingAgent.agent.name })}
          </button>
        )
      }
      section={section}
      onSectionChange={showSection}
      agentName={recipient.agent.name}
      avatarIndex={recipient.avatarIndex}
      onNewChat={() => void chat.newChat()}
      canCreateChat={chat.canCreate}
      settings={
        <AgentProfileDialog
          assignments={office.assignments}
          agentId={recipient.agent.id}
          key={recipient.agent.id}
          mode="edit"
          fixedName={recipient.agent.id === mira.id}
          onRemove={() => removeAgent(recipient.agent.id)}
          access={
            <AgentAccess
              member={recipient}
              locations={locations}
              onChange={setLocations}
            />
          }
          memory={
            <MemoryList
              address={{
                project,
                agentId: recipientId,
                ...(chat.view && { thread: chat.view.thread }),
              }}
            />
          }
          initial={{
            name: recipient.agent.name,
            ...(recipient.agent.specialist && {
              specialist: recipient.agent.specialist,
            }),
            avatarIndex: recipient.avatarIndex,
            jobTitle: recipient.agent.jobTitle ?? "",
            instructions: recipient.agent.instructions ?? "",
          }}
          trigger={
            <IconButton label={t("station.agentSettings")}>
              <Settings />
            </IconButton>
          }
          onSave={(profile) =>
            dispatchOffice({
              type: "editAgent",
              agentId: recipient.agent.id,
              profile,
            })
          }
        />
      }
      chat={
        <ProjectChat
          onOpenFile={openSharedFile}
          suggestHires={office.assignments.length === 1 && !chat.canCreate}
          Review={ReviewButton}
          renderAction={(action, thread) => (
            <DesktopActionCard
              action={action}
              address={{ thread, project, agentId: recipientId }}
              office={office}
              directory={directory}
              locations={locations}
              onDirectory={setDirectory}
              onRemove={removeAgent}
              onLocations={setLocations}
            />
          )}
          work={{
            board: board.data,
            assignments: office.assignments,
            onTicket: setTicket,
            onFlows: () => setPage("workflow"),
            onChat: openChat,
          }}
          avatarIndex={recipient.avatarIndex}
          key={recipientId}
          view={chat.view}
          failed={chat.failed}
          onResume={setLocations}
          project={project}
          agent={recipient.agent}
          locations={locations}
          requests={requests}
          onLocationChange={setLocations}
          providers={providers}
          onSelectModel={(provider, model) =>
            void dispatchOffice({
              type: "selectModel",
              agentId: recipientId,
              provider,
              model,
            })
          }
        />
      }
      team={
        section === "team" && (
          <TeamPanel
            filter={teamFilter}
            onFilterAgent={setTeamFilter}
            onRemove={removeAgent}
            assignments={office.assignments}
            onOpenChat={openChat}
            onOpenConversation={showChat}
            onAdd={({
              name,
              avatarIndex,
              jobTitle,
              instructions,
              specialist,
            }) =>
              dispatchOffice({
                type: "addAgent",
                teamId: recipient.teamId,
                avatarIndex,
                agent: {
                  id: crypto.randomUUID(),
                  name,
                  ...(specialist && { specialist }),
                  ...(jobTitle && { jobTitle }),
                  ...(instructions && { instructions }),
                },
              })
            }
          />
        )
      }
    />
  );

  return (
    <MentionOffice.Provider value={office}>
      {(workspaceError || progressError || draftError) && (
        <p
          role="alert"
          className="fixed top-3 left-1/2 z-50 -translate-x-1/2 rounded-lg bg-raised px-4 py-2 text-sm"
        >
          {t("live.storageError")}
        </p>
      )}
      {showProjects && (
        <ProjectSettings
          locations={locations}
          member={office.assignments.find((a) => a.agent.id === manager.id)!}
          assignments={office.assignments}
          onChange={setLocations}
          onClose={() => setShowProjects(false)}
        />
      )}
      <WorkspaceLayout
        navigation={
          <WorkspaceRail
            onProjects={() => setShowProjects(true)}
            directory={directory}
            setDirectory={setDirectory}
            page={page}
            providers={providers}
            onNavigate={(next) => {
              setFileRequest(undefined);
              setPage(next);
            }}
            attentionCount={
              board.data?.tickets.filter(
                (item) => item.status !== "done" && assignedToMe(item),
              ).length ?? 0
            }
          />
        }
        resizeLabel={t("desk.resize")}
        actions={actions}
      >
        <div
          className={
            page === "office"
              ? "@container relative h-full"
              : "invisible absolute inset-0"
          }
          inert={page !== "office"}
        >
          <LiveOffice
            progress={progress}
            tickets={board.data?.tickets ?? []}
            runs={board.data?.runs ?? []}
            manager={office.assignments.find((a) => a.agent.id === manager.id)!}
            onTicket={setTicket}
            onThread={showChat}
            onStart={startGuide}
            visible={page === "office"}
            office={office}
            onOpenChat={openChat}
          />
        </div>
        {page === "files" && (
          <FilesPage
            key={fileRequest?.id}
            initialPath={fileRequest?.path}
            onDraft={insertIntoChat}
            recipient={recipient.agent.name}
          />
        )}
        {(page === "workflow" || page === "tickets") && !board.data && (
          <p className="p-6 text-sm text-muted">
            {t(board.failed ? "live.storageError" : "live.loading")}
          </p>
        )}
        <ReplyNavigation.Provider value={{ FilePreview: SharedFilePreview }}>
          {page === "tickets" && board.data && (
            <Tickets {...workProps} onPlan={plan} board={board.data} />
          )}
          {board.data && (
            <AssignmentNotice tickets={board.data.tickets} onOpen={setTicket} />
          )}
          {ticket && board.data && (
            <TicketEditor
              {...workProps}
              board={board.data}
              item={ticket}
              onClose={() => setTicket(undefined)}
            />
          )}
        </ReplyNavigation.Provider>
        {page === "workflow" && board.data && (
          <Workflows {...workProps} board={board.data} onTicket={setTicket} />
        )}
      </WorkspaceLayout>
    </MentionOffice.Provider>
  );
}
