import type { ThreadAddress } from "../workspace/locations";
import type { WorkKind, RunStatus } from "../chat/conversation";

export const activityLingerMs = 6000;

export interface OfficeActivity extends ThreadAddress {
  partnerId?: string | null;
  delegatedBy: string | null;
  id: string;
  startedAt: number;
  finishedAt: number | null;
  status: RunStatus;
  action: WorkKind | null;
  ticketId: number | null;
}
