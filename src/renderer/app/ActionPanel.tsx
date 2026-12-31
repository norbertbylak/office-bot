import { useTranslation } from "react-i18next";
import { MessageCircle, MessageSquarePlus, UsersRound } from "lucide-react";
import type { Directory } from "#shared/workspace/directory";
import type { Locations, ThreadAddress } from "#shared/workspace/locations";
import { AccessNotice } from "../features/chat/AccessNotice";
import type { ChatWork } from "../features/chat/attachments/ChatTickets";
import { ProjectChat } from "../features/chat/ProjectChat";
import type { useChatSession } from "../features/chat/useChatSession";
import { ReviewButton } from "../features/review/ReviewButton";
import { TeamPanel } from "../features/team/TeamPanel";
import { PetPortrait } from "../shared/avatars/PetPortrait";
import type { Providers } from "../shared/providers/providerMonitor";
import { useWorkspaceQuery } from "../shared/workspace/useWorkspaceQuery";
import { IconButton } from "../ui/Controls";
import { TabButton, TabPanel, TabsList, TabsRoot } from "../ui/Tabs";
import { AgentSettings } from "./AgentSettings";
import { DesktopActionCard } from "./DesktopActionCard";
import type { useOfficeTeam } from "./useOfficeTeam";

interface ActionPanelProps {
  team: ReturnType<typeof useOfficeTeam>;
  chat: ReturnType<typeof useChatSession>;
  work: Pick<ChatWork, "board" | "onTicket" | "onFlows">;
  providers: Providers;
  locations: Locations;
  directory: Directory;
  onDirectory: (next: Directory) => void;
  onLocations: (next: Locations) => void;
  onOpenFile: (path: string) => void;
  onThread: (address: ThreadAddress) => void;
}

function readRequests() {
  return window.officeBot.accessRequests();
}

export function ActionPanel({
  team,
  chat,
  work,
  providers,
  locations,
  directory,
  onDirectory,
  onLocations,
  onOpenFile,
  onThread,
}: ActionPanelProps) {
  const { t } = useTranslation();
  const { data: requests = [] } = useWorkspaceQuery("requests", readRequests);
  const { office, recipient, section, openChat, removeAgent, dispatchOffice } =
    team;
  const { agent, avatarIndex } = recipient;
  const recipientId = agent.id;
  const heading = section === "chat" ? agent.name : t("station.team");
  const address = {
    agentId: recipientId,
    project: chat.project,
    ...(chat.view && { thread: chat.view.thread }),
  };
  const settings = (
    <AgentSettings
      key={recipientId}
      member={recipient}
      assignments={office.assignments}
      address={address}
      locations={locations}
      onChange={onLocations}
      onRemove={() => removeAgent(recipientId)}
      onSave={(profile) =>
        dispatchOffice({ type: "editAgent", agentId: recipientId, profile })
      }
    />
  );

  return (
    <TabsRoot
      value={section}
      onValueChange={team.showSection}
      className="@container flex h-full flex-col bg-panel"
    >
      <header className="flex min-h-14 shrink-0 flex-wrap items-center gap-1 border-b border-line/60 px-2 py-2 @[290px]:flex-nowrap @[340px]:px-4">
        <div className="flex min-w-0 max-w-full items-center gap-1">
          {section === "chat" && (
            <PetPortrait
              index={avatarIndex}
              className="mr-1 size-8 shrink-0 object-contain"
            />
          )}
          <h1
            title={heading}
            className="min-w-0 truncate text-sm font-semibold tracking-tight"
          >
            {heading}
          </h1>
          {section === "chat" && (
            <>
              <IconButton
                label={t("live.newChat")}
                disabled={!chat.canCreate}
                onClick={() => void chat.newChat()}
              >
                <MessageSquarePlus />
              </IconButton>
              {settings}
            </>
          )}
        </div>
        <TabsList
          aria-label={t("desk.navigation")}
          className="ml-auto flex gap-0.5"
        >
          <TabButton value="chat" label={t("desk.chat")}>
            <MessageCircle />
          </TabButton>
          <TabButton value="team" label={t("station.team")}>
            <UsersRound />
          </TabButton>
        </TabsList>
      </header>

      <AccessNotice
        requests={requests}
        assignments={office.assignments}
        currentThread={section === "chat" ? chat.view?.thread : undefined}
        onChat={onThread}
      />

      <TabPanel value="chat">
        <ProjectChat
          onOpenFile={onOpenFile}
          suggestHires={office.assignments.length === 1 && !chat.canCreate}
          Review={ReviewButton}
          renderAction={(action, thread) => (
            <DesktopActionCard
              action={action}
              address={{ ...address, thread }}
              office={office}
              directory={directory}
              locations={locations}
              onDirectory={onDirectory}
              onRemove={removeAgent}
              onLocations={onLocations}
            />
          )}
          work={{ ...work, assignments: office.assignments, onChat: openChat }}
          avatarIndex={avatarIndex}
          key={chat.view?.thread ?? recipientId}
          view={chat.view}
          failed={chat.failed}
          agent={agent}
          locations={locations}
          requests={requests}
          onLocationChange={onLocations}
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
      </TabPanel>
      <TabPanel value="team">
        {section === "team" && (
          <TeamPanel
            filter={team.teamFilter}
            onFilterAgent={team.setTeamFilter}
            onRemove={removeAgent}
            assignments={office.assignments}
            onOpenChat={openChat}
            onOpenConversation={onThread}
            onAdd={team.addAgent}
          />
        )}
      </TabPanel>
    </TabsRoot>
  );
}
