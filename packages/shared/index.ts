import { desktopOperations } from "../../src/shared/chat/desktop";
import { z } from "zod";

export const protocolVersion = 1;
export const loopback = "127.0.0.1";
export const defaultPort = 4781;
export const endpoint = z
  .string()
  .max(512)
  .transform((value, ctx) => {
    // A bare origin keeps credentials away from redirects, user info and query strings.
    if (
      !/^https:\/\/[a-zA-Z0-9.-]+(:\d{1,5})?\/?$/.test(value) &&
      !/^http:\/\/127\.0\.0\.1:\d{1,5}\/?$/.test(value)
    ) {
      ctx.addIssue({ code: "custom", message: "Expected an HTTPS origin" });
      return z.NEVER;
    }
    return value.replace(/\/$/, "");
  });
export const id = z.string().regex(/^[\w-]{1,100}$/);
export const secret = z.string().regex(/^[\w-]{43}$/);
// Proxy routes rely on normal HTTPS trust. A direct route must also match
// the certificate seen on the computer's screen, including after a reconnect.
export const lan = z.strictObject({
  fingerprint: z.string().regex(/^[a-f0-9]{64}$/),
  hostname: z
    .string()
    .regex(/^[a-zA-Z0-9-]{1,63}\.local$/)
    .optional(),
});
export type Lan = z.infer<typeof lan>;
export const privateIPv4 = z
  .ipv4()
  .refine((address) =>
    /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(address),
  );
const token = { host: id, endpoint, lan: lan.optional() };
export const role = z.enum(["mobile", "desktop"]);
export type Role = z.infer<typeof role>;
function validRoute(route: {
  endpoint: string;
  role: Role;
  lan?: Lan | undefined;
}) {
  if (!route.lan) return true;
  const match = /^https:\/\/([\d.]+):\d+$/.exec(route.endpoint);
  return (
    route.role === "mobile" &&
    !!match &&
    privateIPv4.safeParse(match[1]).success
  );
}
export const invitation = z
  .strictObject({
    ...token,
    invite: secret,
    workspace: id,
    role,
    name: z.string().max(120),
    version: z.literal(protocolVersion),
  })
  .refine(validRoute);
export type Invitation = z.infer<typeof invitation>;
export const pairing = z.strictObject({
  code: z.string().regex(/^\d{6}$/),
  claim: secret,
});
export const session = z
  .strictObject({
    ...token,
    token: secret,
    role,
    workspace: id,
  })
  .refine(validRoute);
export type Session = z.infer<typeof session>;
export const linkRequest = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.literal("join"),
    host: id,
    invite: secret,
    device: z
      .string()
      .trim()
      .min(1)
      .max(64)
      .regex(/^[\p{L}\p{N} ._-]+$/u),
  }),
  z.strictObject({ type: z.literal("claim"), claim: secret }),
]);
export const workspaceEntry = z.object({ name: z.string(), id });
export const offices = z.array(workspaceEntry);
export const topics = z.object({
  workspace: id,
  topics: z.array(z.string().max(160)).max(32),
});
export type Event = z.infer<typeof topics>;
export const operation = z.strictObject({
  workspace: id,
  name: id,
  args: z.array(z.unknown()).max(6),
});
export type Operation = z.infer<typeof operation>;
export const errors = z.enum([
  "denied",
  "expired",
  "invalid",
  "conflict",
  "unavailable",
  "offline",
  "incompatible",
  "limit",
  "busy",
  "agentRequired",
  "management",
  "cancelled",
  "activeOffice",
  "linked",
  "project",
  "locked",
  "hostOnly",
  "activeFlow",
  "duplicate",
]);
export type Failure = z.infer<typeof errors>;
export class RemoteError extends Error {
  constructor(readonly reason: Failure) {
    super(reason);
  }
}
export interface Device {
  management?: boolean;
  id: string;
  name: string;
  role: Role;
  workspace: string;
}
export interface PairingState {
  origin: string;
  direct?: boolean;
  devices: Device[];
  invitation?: {
    value: string;
    qr: string;
    expires: number;
    pending?: { code: string; device: string };
  };
}
export type Control =
  | { type: "status" }
  | { type: "wifi" }
  | { type: "invite"; origin: string }
  | { type: "approve"; code: string }
  | { type: "cancel"; expires?: number }
  | { type: "revoke"; id: string }
  | { type: "management"; id: string; enabled: boolean }
  | { type: "disable" };

export const agent = z.object({
  id,
  name: z.string(),
  jobTitle: z.string(),
  avatar: z.number(),
  provider: z.enum(["codex", "claude"]).optional(),
  modelName: z.string().optional(),
});
const chatLink = z.object({ agentId: id, thread: id, title: z.string() });
export const chatSearch = z.strictObject({
  query: z.string().trim().min(1).max(200),
  before: id.optional(),
});
export const chatResults = z.object({
  more: z.boolean(),
  matches: z.array(
    chatLink.extend({
      id,
      at: z.number(),
      author: z.enum(["user", "agent"]),
      snippet: z.string(),
    }),
  ),
});
export type ChatMatch = z.infer<typeof chatResults>["matches"][number];

export const summary = z.object({
  more: z.boolean().default(false),
  office: workspaceEntry,
  agents: z.array(agent),
  draftThreads: z.array(z.object({ id, agentId: id })).optional(),
  threads: z.array(
    z.object({
      id,
      agentId: id,
      title: z.string(),
      preview: z.string(),
      status: id.optional(),
      at: z.number().optional(),
    }),
  ),
  waiting: z.number(),
  deviceId: id.optional(),
  management: z.boolean().default(false),
  notifications: z.boolean().default(false),
});
export type Summary = z.infer<typeof summary>;
export const conversation = z.object({
  more: z.boolean().default(false),
  thread: id,
  location: z.object({
    id,
    kind: z.enum(["private", "computer", "project"]),
    name: z.string().optional(),
  }),
  turns: z.array(
    z.object({
      id,
      text: z.string(),
      reply: z.string(),
      startedAt: z.number().nullish(),
      finishedAt: z.number().nullish(),
      retry: z.boolean().optional(),
      review: z.boolean().optional(),
      steps: z
        .array(
          z.object({
            id: z.string(),
            kind: z.string(),
            detail: z.string(),
            desktopAction: z
              .object({
                action: z.enum(desktopOperations),
                target: z.string(),
                value: z.string(),
                project: z.string(),
              })
              .optional(),
          }),
        )
        .optional(),
      ticketIds: z.array(z.int().positive()).default([]),
      ticketLinks: z
        .array(
          z.object({ id: z.int().positive(), title: z.string(), status: id }),
        )
        .optional(),
      created: z.array(z.int().positive()).default([]),
      updated: z.array(z.int().positive()).default([]),
      status: z.string(),
      files: z.array(z.object({ name: z.string() })),
    }),
  ),
});
export type Conversation = z.infer<typeof conversation>;
const revision = z.strictObject({
  id: z.int().positive(),
  version: z.int().nonnegative(),
});
export const maxUploadBytes = 6 * 1024 * 1024;
export const attachment = z.strictObject({
  name: z
    .string()
    .min(1)
    .max(200)
    .regex(/^[^/\\\p{Cc}]+$/u),
  data: z
    .string()
    .max((4 * maxUploadBytes) / 3)
    .pipe(z.base64()),
});
export const maxTicketFiles = 12;
export const maxChatTickets = 12;
const uploads = z.array(attachment).min(1).max(maxTicketFiles).optional();
export type Upload = z.infer<typeof attachment>;
export type { TicketFilters } from "../../src/shared/work/ticketSearch";
export const ticketPageSize = 40;
export const ticketQuery = z.strictObject({
  offset: z.int().nonnegative(),
  selected: z.int().positive().optional(),
  query: z.string().max(500).default(""),
  decisions: z.boolean().default(false),
  agentId: id.optional(),
  goalId: z.int().positive().optional(),
  done: z.boolean().optional(),
});
export const fileRequest = z.strictObject({
  ticket: z.int().positive(),
  file: z.int().positive(),
  question: z.int().nonnegative().optional(),
});
export const ticketPreview = z.discriminatedUnion("kind", [
  z.object({
    kind: z.enum(["image", "markdown", "text"]),
    content: z.string(),
  }),
  z.object({ kind: z.enum(["unsupported", "large"]) }),
]);
const ticketFile = z.object({
  id: z.int().positive(),
  name: z.string(),
  bytes: z.int().nonnegative().nullable(),
  type: z.string(),
  question: z.int().nonnegative().optional(),
});
export type TicketFile = z.infer<typeof ticketFile>;
const stage = z.strictObject({ id, label: z.string() });
const mention = z.strictObject({
  start: z.int().nonnegative(),
  agentId: id,
  name: z.string().min(1),
});
const mentions = z.array(mention);
const files = z.array(ticketFile);
const question = z.object({
  id: z.int().optional(),
  agentId: id.optional(),
  text: z.string(),
  suggestions: z.array(z.string()),
  requestType: z.enum(["question", "decision", "materials"]).optional(),
  isOutput: z.literal(true).optional(),
  consultation: z
    .object({
      agentId: id,
      escalation: z.string().optional(),
      reason: z.string().optional(),
    })
    .optional(),
});
const entry = z.object({
  kind: z
    .enum([
      "comment",
      "queued",
      "reply",
      "handoff",
      "result",
      "pause",
      "assignment",
      "denied",
    ])
    .optional(),
  at: z.number(),
  authorId: id.nullable().optional(),
  toId: id.nullable().optional(),
  text: z.string(),
  mentions: z.array(mention).optional(),
});
const answered = question.extend({
  id: z.int(),
  agentId: id,
  at: z.number().optional(),
  answeredAt: z.number().optional(),
  reply: z.object({
    choice: z.string().nullable(),
    comment: z.string(),
    files: files.optional(),
  }),
});
const report = z.discriminatedUnion("state", [
  z.object({ state: z.literal("sent"), text: z.string() }),
  z.object({ state: z.literal("failed"), reason: z.string().optional() }),
  z.object({ state: z.enum(["queued", "running"]) }),
]);
export type DiscussionEntry = z.infer<typeof entry> | z.infer<typeof answered>;

export const board = z.object({
  counts: z
    .object({
      open: z.int().nonnegative(),
      completed: z.int().nonnegative(),
      groups: z.record(z.string(), z.int().nonnegative()),
    })
    .optional(),
  goals: z.array(z.object({ id: z.int(), name: z.string() })).optional(),
  more: z.boolean(),
  statuses: z.array(z.object({ id, label: z.string() })),
  tickets: z.array(
    revision.strip().extend({
      title: z.string(),
      description: z.string(),
      agentId: z.string().nullable(),
      status: id,
      position: z.number(),
      editable: z.boolean(),
      dependsOn: z.array(z.int()).optional(),
      mentions: mentions.optional(),
      goalId: z.int().nullable().optional(),
      canDelete: z.boolean().optional(),
      canAddress: z.boolean().optional(),
      reportFailed: z.boolean().optional(),
      revisionFailed: z.boolean().optional(),
      worktree: z.boolean().optional(),
      files: z.array(ticketFile),
      answers: z.array(
        z.object({
          id: z.number(),
          agentId: z.string(),
          text: z.string(),
          outputVersion: z.number().optional(),
          choice: z.string().nullable(),
          comment: z.string(),
          files: z.array(ticketFile),
        }),
      ),
      canComment: z.boolean(),
      operation: z.enum(["queue", "pauseTicket", "resumeTicket"]).optional(),
      reason: z
        .enum([
          "assignAgent",
          "ownerTask",
          "noProject",
          "dependencies",
          "rejected",
          "activeWork",
          "approval",
          "noChat",
          "queued",
          "reporting",
        ])
        .optional(),
      waitingOn: z.array(z.number()),
      unavailableAgents: z.array(z.string()),
      chats: z.array(chatLink).default([]),
      question: question
        .extend({
          id: z.int().nonnegative(),
          agentId: id,
          outputVersion: z.number().optional(),
          workflow: z.boolean(),
          acceptsFiles: z.boolean(),
        })
        .optional(),
      result: entry.optional(),
      activity: z.array(z.union([answered, entry])),
      canMessage: z.boolean().optional(),
      canResume: z.boolean().optional(),
      approval: z.boolean().optional(),
      outputVersion: z.int().optional(),
      report: report.nullish(),
      creatorId: id.nullish(),
      blockReason: z.string().optional(),
      note: z.string().optional(),
      dependencies: z
        .array(
          z.object({
            id: z.int(),
            title: z.string(),
            status: id,
            label: z.string().optional(),
          }),
        )
        .optional(),
    }),
  ),
});
export type Board = z.infer<typeof board>;
export type Ticket = Board["tickets"][number];
const current = { current: revision };
export const action = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.literal("ticket"),
    current: revision.optional(),
    newGoal: z.string().optional(),
    removedFiles: z.array(z.int().positive()).optional(),
    files: uploads,
    draft: z.strictObject({
      mentions: mentions.optional(),
      dependsOn: z.array(z.int().positive()).optional(),
      goalId: z.int().positive().nullable().optional(),
      project: z.string().nullable().optional(),
      title: z.string(),
      description: z.string(),
      agentId: id.nullable(),
      status: id,
    }),
  }),
  z.strictObject({
    type: z.literal("comment"),
    mentions: mentions.optional(),
    recipientId: id.optional(),
    ...current,
    text: z.string(),
    position: z.int().nonnegative(),
  }),
  z.strictObject({
    type: z.literal("answerTicket"),
    question: z.int().nonnegative().optional(),
    files: uploads,
    ...current,
    reply: z.strictObject({
      choice: z.string().nullable(),
      comment: z.string(),
    }),
  }),
  z.strictObject({
    type: z.literal("queue"),
    tickets: z.array(revision).min(1),
  }),
  z.strictObject({
    type: z.literal("deleteTicket"),
    ...current,
    position: z.int().nonnegative(),
  }),
  z.strictObject({ type: z.literal("takeQuestion"), ...current }),
  z.strictObject({ type: z.literal("retryReport"), ...current }),
  z.strictObject({ type: z.literal("retryRevision"), ...current }),
  z.strictObject({
    type: z.literal("statuses"),
    previous: z.array(stage),
    statuses: z.array(stage),
  }),
  z.strictObject({
    type: z.literal("workflow"),
    current: revision.optional(),
    enabled: z.boolean(),
    draft: z.strictObject({
      name: z.string(),
      schedule: z.enum(["manual", "daily", "weekdays", "interval"]),
      minutes: z.int(),
      time: z.string(),
      steps: z.array(
        z.strictObject({
          agentId: z.string(),
          project: z.string().optional(),
          kind: z.enum(["agent", "condition", "script"]).optional(),
          prompt: z.string(),
          approval: z.boolean(),
        }),
      ),
    }),
  }),
  z.strictObject({
    type: z.enum(["run", "pause", "resume", "delete"]),
    ...current,
  }),
  z.strictObject({ type: z.literal("cancel"), runId: z.int().positive() }),
  z.strictObject({ type: z.literal("pauseTicket"), ...current }),
  z.strictObject({ type: z.literal("resumeTicket"), ...current }),
]);
export type Action = z.infer<typeof action>;
export const message = z.strictObject({
  agentId: id,
  thread: id,
  locationId: id,
  id,
  text: z.string().max(20000),
  file: attachment.optional(),
  files: z.array(attachment).max(64).optional(),
  ticketIds: z.array(z.int().positive()).max(maxChatTickets).optional(),
  mentions: mentions.optional(),
});
export const readChat = z.strictObject({
  agentId: id,
  thread: id.optional(),
  fresh: z.boolean().optional(),
  through: id.optional(),
  before: id.optional(),
});
export const stop = z.strictObject({ agentId: id, thread: id, id });
export const ticketCommand = z.strictObject({ id, action });
export const pushToken = z
  .string()
  .regex(/^Expo(nent)?PushToken\[[\w-]{8,256}\]$/);
export const accept = z.object({ accepted: z.literal(true) });
export const result = z.object({ data: z.unknown() });
export const request = z.object({ version: z.number(), payload: z.unknown() });
export { z };
export * from "./management";
