import { it, expect } from "vitest";
import type { OfficeCommand } from "#shared/office/team";
import type { WorkCommand } from "#shared/work/board";
import type { ProgressCommand } from "#shared/office/progress";
import type { WorkspaceBridge } from "#shared/workspace/bridge";
import type { Capability } from "#shared/workspace/execution";
import type { WorkspaceChange } from "#shared/workspace/directory";
import { desktopOperations, type DesktopAction } from "#shared/chat/desktop";
import { officeTools, policy, type OfficeTool } from "./registry";

// Adding a UI command requires choosing a chat capability or a deliberate
// human boundary. Workflows cannot impersonate the user on decisions.
type Route = OfficeTool["name"] | DesktopAction["action"] | "human";
// Include renderer-facing operations even when they are intentionally private
// to the user (drafts, authentication, approvals and local window controls).
const bridge = {
  saveDraft: "human",
  office: "read_agent",
  officeActivity: "read_agent",
  progress: "progress",
  changeProgress: "decorate",
  workBoard: "read_tickets",
  changeWork: "update_tickets",
  openWebLink: "human",
  providerInfo: "provider_info",
  connect: "human",
  changeWorkspace: "workspaces",
  removeWorkspace: "removeWorkspace",
  removeAgent: "removeAgent",
  open: "human",
  finishSetup: "human",
  resetSetup: "human",
  changeOffice: "edit_agent",
  signIn: "human",
  desktopStatus: "human",
  accessRequests: "human",
  decideAccess: "human",
  changeAccess: "projectAccess",
  addProject: "addProject",
  selectLocation: "selectProject",
  review: "read_review",
  history: "search_history",
  chat: "read_chat",
  memories: "search_memory",
  sharedFiles: "list_shared",
  previewSharedFile: "read_shared",
  showSharedFolder: "human",
  showTicketFolder: "human",
  addSharedFiles: "addSharedFiles",
  chooseTicketFiles: "human",
  previewTicketFile: "human",
  chooseFiles: "chooseFiles",
  removeFile: "human",
  newChat: "human",
  sendMessage: "human",
  retryMessage: "human",
  stop: "human",
  updateMemory: "edit_memory",
  onProviderUsage: "provider_info",
  onChange: "human",
} satisfies Record<keyof WorkspaceBridge, Route>;
const execution = {
  fullAccess: "fullAccess",
  automatic: "automatic",
  computerUse: "computerUse",
} satisfies Record<Capability, DesktopAction["action"]>;
const work = {
  ticket: "update_tickets",
  deleteTicket: "delete_tickets",
  comment: "comment_ticket",
  queue: "control_ticket",
  pauseTicket: "control_ticket",
  resumeTicket: "control_ticket",
  retryReport: "control_ticket",
  retryRevision: "control_ticket",
  answerTicket: "human",
  takeQuestion: "human",
  workflow: "edit_workflow",
  cancel: "control_workflow",
  pause: "control_workflow",
  run: "control_workflow",
  resume: "control_workflow",
  delete: "control_workflow",
  statuses: "set_statuses",
} satisfies Record<WorkCommand["type"], Route>;
const office = {
  selectProvider: "human",
  selectModel: "select_model",
  editAgent: "edit_agent",
  addAgent: "create_agents",
} satisfies Record<OfficeCommand["type"], Route>;
const progress = {
  dismiss: "human",
  viewResult: "human",
  buy: "decorate",
  place: "decorate",
  store: "decorate",
} satisfies Record<ProgressCommand["type"], Route>;
const workspace = {
  create: "createWorkspace",
  switch: "switchWorkspace",
  rename: "renameWorkspace",
} satisfies Record<WorkspaceChange["type"], Route>;

it("exposes each mapped action to all teammates, with hiring delegated and personal decisions reserved", () => {
  const chat = officeTools.chat
    .unwrap()
    .options.map((option) => option.shape.name.value);
  const manager = officeTools.manager
    .unwrap()
    .options.map((option) => option.shape.name.value);
  const available = new Set<string>([...desktopOperations, ...chat]);
  expect(chat).toContain("delegate_to_manager");
  for (const route of Object.values({
    ...bridge,
    ...execution,
    ...work,
    ...office,
    ...progress,
    ...workspace,
  })) {
    if (route === "human") continue;
    if (route === "create_agents") expect(manager).toContain(route);
    else expect(available.has(route)).toBe(true);
  }
  expect(new Set([...chat, ...manager, "set_workflow_state"])).toEqual(
    new Set(Object.keys(policy)),
  );
  expect(
    manager.filter(
      (name) => name !== "create_agents" && name !== "request_access",
    ),
  ).toEqual(chat.filter((name) => name !== "delegate_to_manager"));
  const collaboration = [
    "ask_agent",
    "attach_files",
    "comment_ticket",
    "list_shared",
    "plan_ticket",
    "read_agent",
    "read_shared",
    "read_tickets",
    "read_workflow",
    "search_guidance",
    "search_memory",
    "search_tickets",
    "update_tickets",
  ];
  expect(chat).toEqual(expect.arrayContaining(collaboration));
  for (const mode of ["workflow", "ticket"] as const)
    expect(
      officeTools[mode]
        .unwrap()
        .options.map((option) => option.shape.name.value)
        .sort(),
    ).toEqual(
      [
        ...collaboration,
        ...(mode === "ticket" ? ["use_project"] : ["set_workflow_state"]),
      ].sort(),
    );
});
