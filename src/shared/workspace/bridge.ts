import type { Control, PairingState } from "@office-bot/shared";
export type ConnectionCommand =
  | { type: "status" | "local" | "cancel" | "poll" }
  | { type: "join"; value: string }
  | { type: "open" | "forget"; host: string };
export type Connections = {
  hosts: { host: string; endpoint: string }[];
  active: string | null;
  code: string | null;
  persistent: boolean;
  state: "connecting" | "online" | "offline" | "denied";
};
import type { TicketFile } from "../work/tickets";
import type { OfficeActivity } from "../office/activity";
import type { Office, OfficeCommand } from "../office/team";
import type { Progress, ProgressCommand } from "../office/progress";
import type { Memory } from "../chat/memory";
import type { ChatView, Conversation, SendRequest } from "../chat/conversation";
import type { TurnReview } from "../chat/review";
import type { SharedListing, SharedPreview } from "./files";
import type { Directory, WorkspaceChange } from "./directory";
import type {
  Connection,
  Provider,
  ProviderInfo,
  LimitWindow,
} from "../chat/providers";
import type { WorkBoard, WorkCommand } from "../work/board";
import type {
  AccessRequest,
  AccessChange,
  AccessDecision,
  AccessLevel,
  ChatAddress,
  ThreadAddress,
  Locations,
} from "./locations";

import type { DraftKey, Drafts, FileDraftKey } from "./drafts";

export interface Workspace {
  scope?: string;
  drafts: Drafts;
  directory: Directory;
  office: Office;
  locations: Locations;
}

export type LaunchResult =
  | { step: "setup"; firstRun: boolean; connections: Connection[] }
  | { step: "configure"; workspace: Workspace; providers: Provider[] }
  | { step: "open"; workspace: Workspace };

export type WorkspaceTopic =
  | "files"
  | "desktop"
  | "requests"
  | "team"
  | "progress"
  | "activity"
  | `chat:${string}`
  | "history"
  | "memory"
  | "board";

export function chatTopic(agentId: string): WorkspaceTopic {
  return `chat:${agentId}`;
}

export type NotifyWorkspace = (...topics: WorkspaceTopic[]) => void;

export interface WorkspaceBridge {
  connections(command: ConnectionCommand): Promise<Connections>;
  devices(command: Control): Promise<PairingState>;
  saveDraft(key: DraftKey, value: Drafts[DraftKey] | null): Promise<void>;
  office(): Promise<Office>;
  officeActivity(): Promise<OfficeActivity[]>;
  progress(): Promise<Progress>;
  changeProgress(command: ProgressCommand): Promise<void>;
  workBoard(): Promise<WorkBoard>;
  changeWork(command: WorkCommand, requestId: string): Promise<void>;
  openWebLink(url: string): Promise<void>;
  providerInfo(provider: Provider): Promise<ProviderInfo>;
  connect(provider: Provider): Promise<void>;
  changeWorkspace(command: WorkspaceChange): Promise<Directory>;
  removeWorkspace(id: string): Promise<"removed" | "busy">;
  removeAgent(
    id: string,
  ): Promise<{ office: Office; locations: Locations } | "busy" | "activeFlow">;
  open(action: "check" | "continue"): Promise<LaunchResult>;
  finishSetup(provider: Provider): Promise<Workspace>;
  resetSetup(): Promise<void>;
  changeOffice(command: OfficeCommand): Promise<Office>;
  signIn(address: ChatAddress): Promise<void>;
  accessRequests(): Promise<AccessRequest[]>;
  decideAccess(id: string, decision: AccessDecision): Promise<Locations>;
  changeAccess(command: AccessChange): Promise<Locations>;
  addProject(
    address: ChatAddress,
    team: AccessLevel,
    select: boolean,
  ): Promise<Locations | null>;
  selectLocation(address: ChatAddress, location: string): Promise<Locations>;
  review(address: ThreadAddress, turnId: string): Promise<TurnReview>;
  history(ticket?: number): Promise<Conversation[]>;
  chat(agentId: string, thread?: string): Promise<ChatView>;
  memories(address: ChatAddress): Promise<Memory[]>;
  sharedFiles(): Promise<SharedListing>;
  previewSharedFile(path: string): Promise<SharedPreview>;
  showSharedFolder(path?: string): Promise<void>;
  showTicketFolder(id: number): Promise<void>;
  addSharedFiles(): Promise<number | null>;
  chooseTicketFiles(
    key: FileDraftKey,
    draft: Drafts[FileDraftKey],
  ): Promise<TicketFile[]>;
  previewTicketFile(
    ticket: number | FileDraftKey,
    file: number,
    thumbnail?: boolean,
  ): Promise<SharedPreview>;
  chooseFiles(address: ThreadAddress): Promise<boolean>;
  removeFile(address: ThreadAddress, id: string): Promise<void>;
  newChat(address: ChatAddress): Promise<string>;
  sendMessage(request: SendRequest): Promise<void>;
  retryMessage(
    address: ThreadAddress,
    turnId: string,
    confirmed: boolean,
  ): Promise<void>;
  stop(address: ChatAddress, id: string): Promise<void>;
  updateMemory(
    address: ChatAddress,
    id: number,
    text: string | null,
  ): Promise<void>;
  onProviderUsage(
    callback: (provider: Provider, windows: LimitWindow[]) => void,
  ): () => void;
  onChange(topic: WorkspaceTopic, callback: () => void): () => void;
}
