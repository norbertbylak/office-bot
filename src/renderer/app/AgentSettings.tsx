import { useTranslation } from "react-i18next";
import { Settings } from "lucide-react";
import { mira, type Assignment, type AgentProfile } from "#shared/office/team";
import type { ChatAddress, Locations } from "#shared/workspace/locations";
import { MemoryList } from "../features/memory/MemoryList";
import { AgentAccess } from "../features/workspaces/ProjectSettings";
import { AgentProfileDialog } from "../features/team/AgentProfileDialog";
import { IconButton } from "../ui/Controls";
import type { DeleteResult } from "../ui/DeleteButton";

interface AgentSettingsProps {
  assignments: readonly Assignment[];
  member: Assignment;
  address: ChatAddress;
  locations: Locations;
  onChange: (next: Locations) => void;
  onRemove: () => Promise<DeleteResult>;
  onSave: (profile: AgentProfile) => Promise<boolean>;
}

export function AgentSettings({
  assignments,
  member,
  address,
  locations,
  onChange,
  onRemove,
  onSave,
}: AgentSettingsProps) {
  const { t } = useTranslation();
  const { agent, avatarIndex } = member;

  return (
    <AgentProfileDialog
      assignments={assignments}
      agentId={agent.id}
      mode="edit"
      fixedName={agent.id === mira.id}
      onRemove={onRemove}
      onSave={onSave}
      access={
        <AgentAccess
          member={member}
          locations={locations}
          onChange={onChange}
        />
      }
      memory={<MemoryList address={address} />}
      initial={{
        name: agent.name,
        ...(agent.specialist && { specialist: agent.specialist }),
        avatarIndex,
        jobTitle: agent.jobTitle ?? "",
        instructions: agent.instructions ?? "",
      }}
      trigger={
        <IconButton label={t("station.agentSettings")}>
          <Settings />
        </IconButton>
      }
    />
  );
}
