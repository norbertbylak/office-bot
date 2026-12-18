import type { ReviewSummary } from "#shared/chat/review";
import type { ThreadAddress } from "#shared/workspace/locations";

export interface ReviewEntryProps {
  address: ThreadAddress;
  agentName: string;
  avatarIndex: number;
  turnId: string;
  title: string;
  summary: ReviewSummary;
  onDraft: (notes: string[]) => boolean;
}
