import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { MessageCircle, MessageSquarePlus, UsersRound } from "lucide-react";
import { PetPortrait } from "../shared/avatars/PetPortrait";
import { IconButton } from "../ui/Controls";
import { TabButton, TabPanel, TabsList, TabsRoot } from "../ui/Tabs";

interface ActionPanelProps {
  section: string;
  onSectionChange: (section: string) => void;
  agentName: string;
  avatarIndex: number;
  canCreateChat: boolean;
  onNewChat: () => void;
  notice?: ReactNode;
  settings: ReactNode;
  chat: ReactNode;
  team: ReactNode;
}

export function ActionPanel({
  section,
  onSectionChange,
  agentName,
  avatarIndex,
  canCreateChat,
  onNewChat,
  settings,
  notice,
  chat,
  team,
}: ActionPanelProps) {
  const { t } = useTranslation();
  const headings: Record<string, string> = {
    chat: agentName,
    team: t("station.team"),
  };

  return (
    <TabsRoot
      value={section}
      onValueChange={onSectionChange}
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
            title={headings[section]}
            className="min-w-0 truncate text-sm font-semibold tracking-tight"
          >
            {headings[section]}
          </h1>
          {section === "chat" && (
            <>
              <IconButton
                label={t("live.newChat")}
                disabled={!canCreateChat}
                onClick={onNewChat}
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
      {notice}
      <TabPanel value="chat">{chat}</TabPanel>
      <TabPanel value="team">{team}</TabPanel>
    </TabsRoot>
  );
}
