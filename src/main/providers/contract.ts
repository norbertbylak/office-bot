import type { OperationKind } from "#shared/workspace/locations";
import type { OfficeTool } from "../tools/registry";
import type { RunStatus, WorkStep } from "#shared/chat/conversation";
import type { NewFact } from "#shared/chat/memory";
import type {
  ModelSelection,
  ProviderInfo,
  LimitWindow,
} from "#shared/chat/providers";
import type { WorkAnswer } from "#shared/work/board";
import type { RunWorkspace } from "../workspace/agent-workspace";

export type Approval = (
  operation: OperationKind,
  detail: string,
  signal: AbortSignal,
) => Promise<boolean>;

export interface PromptSnapshot {
  profile: string;
  work?: string;
  memories?: string;
}

export interface TokenUsage {
  uncached: number;
  cached: number;
  output: number;
}

export interface ProviderTurn {
  approve?: Approval;
  workspace: RunWorkspace;
  prompt: string;
  // Only a live CLI session knows whether the previous input is still present.
  sessionInput?: (previous?: PromptSnapshot) => {
    snapshot: PromptSnapshot;
    prompt: string;
    images: NonNullable<ProviderTurn["images"]>;
  };
  onInput?: (bytes: number) => void;
  onTokens?: (usage: TokenUsage) => void;
  response: {
    schema: object;
    parse(value: unknown): AgentAnswer;
  };
  images?: { path: string; mediaType: string }[];
  signal: AbortSignal;
  model?: ModelSelection | undefined;
  sessionId?: string | undefined;
  bind: (id: string) => void;
  // Take over sidebar organization for new persistent Codex threads.
  onNewThread?: (id: string) => void;
  // Current reply text replaces the previous preview for this turn.
  onReply?: ((reply: string) => void) | undefined;
  progress?: (phase: "working" | "retrying") => void;
  activity: (step: WorkStep) => void;
}

export class SessionUnavailable extends Error {}

export class ProviderFailure extends Error {
  constructor(readonly status: Exclude<RunStatus, "running" | "complete">) {
    super(status);
  }
}

// Surface a safe setup hint while retaining the existing turn failure status.
export class ConfigurationFailure extends ProviderFailure {
  constructor() {
    super("login");
  }
}

export interface AgentAnswer extends WorkAnswer {
  dependencies?: string[][];
  tool?: OfficeTool | null;
  reply: string;
  memories?: NewFact[];
}

export interface ChatProvider {
  requireLogin(
    file: string,
    directory: string,
    signal: AbortSignal,
  ): Promise<void>;
  readInfo(signal: AbortSignal): Promise<ProviderInfo>;
  sendMessage(turn: ProviderTurn): Promise<AgentAnswer>;
  signIn?(signal: AbortSignal): Promise<void>;
  onUsage?(listener: (windows: LimitWindow[]) => void): () => void;
  shutdown(): void;
}
