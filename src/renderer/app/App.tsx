import { useState, useCallback } from "react";
import { useTranslation } from "react-i18next";
import { Tooltip } from "radix-ui";
import { hasResult, type FirstStep } from "#shared/office/progress";
import {
  assignedToMe,
  type Ticket,
  type TicketDraft,
} from "#shared/work/tickets";
import type { Workspace } from "#shared/workspace/bridge";
import { privateSpace, type ThreadAddress } from "#shared/workspace/locations";
import { useChatSession } from "../features/chat/useChatSession";
import { FilesPage } from "../features/files/FilesPage";
import { useProgress } from "../features/progress/useProgress";
import { ReviewButton } from "../features/review/ReviewButton";
import { AssignmentNotice } from "../features/tickets/AssignmentNotice";
import { Tickets } from "../features/tickets/Tickets";
import { TicketDialog } from "../features/tickets/editor/TicketDialog";
import { Workflows } from "../features/workflow/Workflows";
import { ProjectSettings } from "../features/workspaces/ProjectSettings";
import { SharedFilePreview } from "../shared/files/PreviewContents";
import { ReplyNavigation } from "../shared/markdown/ReplyLink";
import { MentionOffice } from "../shared/mentions/MentionText";
import { useProviders } from "../shared/providers/useProviders";
import {
  createDraftStore,
  DraftContext,
  useDraftStore,
} from "../shared/workspace/drafts";
import { emptyChat } from "../shared/workspace/chatDraft";
import { useWorkspaceQuery } from "../shared/workspace/useWorkspaceQuery";
import { WorkspaceLayout } from "../ui/WorkspaceLayout";
import { ActionPanel } from "./ActionPanel";
import { LiveOffice } from "./LiveOffice";
import { WorkspaceRail, type WorkspacePage } from "./navigation/WorkspaceRail";
import { useOfficeTeam } from "./useOfficeTeam";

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

interface WorkspaceViewProps extends AppProps {
  draftError: boolean;
}

function WorkspaceView({ initial, draftError }: WorkspaceViewProps) {
  const { t } = useTranslation();

  const [showProjects, setShowProjects] = useState(false);
  const board = useWorkspaceQuery("board", readBoard);
  const [ticket, setTicket] = useState<Ticket | TicketDraft>();
  const providers = useProviders();
  const [directory, setDirectory] = useState(initial.directory);
  const [locations, setLocations] = useState(initial.locations);
  const [planFailed, setPlanFailed] = useState(false);
  const drafts = useDraftStore();
  const team = useOfficeTeam(initial.office, (next) => {
    setTicket(undefined);
    setLocations(next);
  });
  const { office, recipient, section, openChat } = team;
  const manager = team.manager.agent;
  const recipientId = recipient.agent.id;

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

  const defaultProject =
    locations.selected[recipientId] ?? privateSpace(recipientId);
  const chat = useChatSession(defaultProject, recipientId);

  const { progress, failed: progressError } = useProgress(
    section === "chat" && !chat.failed ? chat.view : undefined,
    board.data?.tickets,
  );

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
    setPlanFailed(false);
    void window.officeBot
      .newChat({ agentId, project })
      .then((thread) => {
        drafts.write(`chat:${thread}`, { ...emptyChat(), text: prompt });
        showChat({ agentId, project, thread });
      })
      .catch(() => setPlanFailed(true));
  }

  function insertIntoChat(content: { reference: string } | { text: string }) {
    if (!chat.insertIntoChat(content)) {
      return false;
    }
    openChat(recipientId);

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

  return (
    <MentionOffice.Provider value={office}>
      {(team.failed || planFailed || progressError || draftError) && (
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
          member={team.manager}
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
        actions={
          <ActionPanel
            team={team}
            chat={chat}
            providers={providers}
            directory={directory}
            locations={locations}
            onDirectory={setDirectory}
            onLocations={setLocations}
            onOpenFile={openSharedFile}
            onThread={showChat}
            work={{
              board: board.data,
              onTicket: setTicket,
              onFlows: () => setPage("workflow"),
            }}
          />
        }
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
            manager={team.manager}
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
            <TicketDialog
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
