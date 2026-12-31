import { useEffect, useState } from "react";
import {
  officeManager,
  type AgentProfile,
  type Office,
  type OfficeCommand,
} from "#shared/office/team";
import type { Locations } from "#shared/workspace/locations";

export function useOfficeTeam(
  initial: Office,
  onRemoved: (locations: Locations) => void,
) {
  const [office, setOffice] = useState(initial);
  const [failed, setFailed] = useState(false);
  const [section, setSection] = useState("chat");
  const [teamFilter, setTeamFilter] = useState<string>();
  const manager = officeManager(office.assignments);
  const managerSeat = office.assignments.find(
    (member) => member.agent.id === manager.id,
  )!;
  const [recipientId, setRecipientId] = useState(manager.id);
  const recipient =
    office.assignments.find((member) => member.agent.id === recipientId) ??
    managerSeat;

  useEffect(
    () =>
      window.officeBot.onChange("team", () => {
        void window.officeBot
          .office()
          .then(setOffice)
          .catch(() => setFailed(true));
      }),
    [],
  );

  async function dispatchOffice(command: OfficeCommand) {
    try {
      const next = await window.officeBot.changeOffice(command);
      setOffice(next);
      setFailed(false);
      if (command.type === "addAgent" && command.agent.specialist) {
        setRecipientId(command.agent.id);
        setSection("chat");
      }

      return true;
    } catch {
      setFailed(true);

      return false;
    }
  }

  function addAgent({
    name,
    avatarIndex,
    jobTitle,
    instructions,
    specialist,
  }: AgentProfile) {
    return dispatchOffice({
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
    });
  }

  async function removeAgent(id: string) {
    const result = await window.officeBot.removeAgent(id);
    if (typeof result === "string") {
      return result;
    }
    setTeamFilter(undefined);
    setRecipientId((current) => (current === id ? manager.id : current));
    setOffice(result.office);
    onRemoved(result.locations);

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

  return {
    office,
    manager: managerSeat,
    recipient,
    failed,
    section,
    teamFilter,
    setTeamFilter,
    showSection,
    openChat,
    addAgent,
    removeAgent,
    dispatchOffice,
  };
}
