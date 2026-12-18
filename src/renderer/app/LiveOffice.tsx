import { useEffect, useMemo, useState } from "react";
import { activityLingerMs } from "#shared/office/activity";
import {
  hasResult,
  type Decoration,
  type Progress,
  type FirstStep,
} from "#shared/office/progress";
import type { Assignment, Office } from "#shared/office/team";
import type { Ticket } from "#shared/work/tickets";
import type { Run } from "#shared/work/workflows";
import type { ThreadAddress } from "#shared/workspace/locations";
import { floorActivity } from "../features/office/activity";
import { OfficeFloor } from "../features/office/viewport/OfficeFloor";
import { OfficeRewards } from "../features/progress/OfficeRewards";
import { useWorkspaceQuery } from "../shared/workspace/useWorkspaceQuery";

function readActivity() {
  return window.officeBot.officeActivity();
}

interface LiveOfficeProps {
  progress: Progress | undefined;
  office: Office;
  manager: Assignment;
  visible: boolean;
  tickets: Ticket[];
  runs: Run[];
  onTicket: (ticket: Ticket) => void;
  onOpenChat: (id: string) => void;
  onThread: (address: ThreadAddress) => void;
  onStart: (step: FirstStep) => void;
}

export function LiveOffice({
  progress,
  office,
  manager,
  visible,
  tickets,
  runs,
  onTicket,
  onOpenChat,
  onThread,
  onStart,
}: LiveOfficeProps) {
  const activity = useWorkspaceQuery("activity", readActivity);
  const [cutoff, setCutoff] = useState(0);
  const [preview, setPreview] = useState<Decoration>();
  const turns = useMemo(
    () =>
      activity.failed
        ? []
        : (activity.data ?? []).filter(
            (turn) => !turn.finishedAt || turn.finishedAt > cutoff,
          ),
    [activity, cutoff],
  );
  const nextExpiry = Math.min(
    ...turns.map((turn) => turn.finishedAt ?? Infinity),
  );
  useEffect(() => {
    if (!Number.isFinite(nextExpiry)) {
      return;
    }
    const timer = setTimeout(
      () => setCutoff(nextExpiry),
      Math.max(0, nextExpiry + activityLingerMs - Date.now()),
    );

    return () => clearTimeout(timer);
  }, [nextExpiry]);
  const floor = useMemo(
    () => floorActivity(turns, tickets, runs),
    [turns, tickets, runs],
  );
  const placed = progress?.placed ?? [];

  return (
    <>
      <OfficeFloor
        office={office}
        visible={visible}
        activity={floor}
        placed={placed}
        preview={preview}
        onSelect={(badge) => {
          if (badge.ticket) {
            onTicket(badge.ticket);
          } else {
            onThread(badge.conversation);
          }
        }}
        onOpenChat={onOpenChat}
      />
      {progress && visible && (
        <OfficeRewards
          name={manager.agent.name}
          avatar={manager.avatarIndex}
          onStart={onStart}
          progress={progress}
          canReview={tickets.some(hasResult)}
          preview={preview}
          onPreview={setPreview}
        />
      )}
    </>
  );
}
