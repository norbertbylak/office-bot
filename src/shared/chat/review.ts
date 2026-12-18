export interface ChangeCount {
  added: number;
  removed: number;
}

export interface ReviewSummary extends ChangeCount {
  files: number;
  partial: boolean;
}

export interface ChangeBlock {
  kind: "context" | "addition" | "deletion";
  text: string;
}

export interface FileChange extends ChangeCount {
  path: string;
  status: "created" | "deleted" | "modified";
  blocks: ChangeBlock[];
  unavailable?: "large" | "binary";
}

export interface ReviewCommit {
  id: string;
  paths: string[];
  partial: boolean;
}

export interface TurnReview {
  commits?: ReviewCommit[];
  files: FileChange[];
  partial: boolean;
}

export function summarize(review: TurnReview): ReviewSummary {
  const count = {
    files: review.files.length,
    partial: review.partial,
    added: 0,
    removed: 0,
  };
  for (const file of review.files) {
    count.added += file.added;
    count.removed += file.removed;
  }
  return count;
}
