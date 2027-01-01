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
});
export const summary = z.object({
  more: z.boolean().default(false),
  office: workspaceEntry,
  agents: z.array(agent),
  draftThreads: z.array(z.object({ id, agentId: id })).optional(),
  threads: z.array(
    z.object({ id, agentId: id, title: z.string(), preview: z.string() }),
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
const fileRef = z.object({ id: z.int().positive(), name: z.string() });
const stage = z.strictObject({ id, label: z.string() });
const mentions = z.array(
  z.strictObject({
    agentId: id,
    name: z.string(),
    start: z.int().nonnegative(),
  }),
);
export const board = z.object({
  goals: z.array(z.object({ id: z.int(), name: z.string() })).optional(),
  statuses: z.array(z.object({ id, label: z.string() })),
  tickets: z.array(
    revision.strip().extend({
      title: z.string(),
      description: z.string(),
      agentId: z.string().nullable(),
      status: id,
      position: z.number(),
      editable: z.boolean(),
      files: z.array(fileRef).optional(),
      dependsOn: z.array(z.int()).optional(),
      mentions: mentions.optional(),
      goalId: z.int().nullable().optional(),
      canDelete: z.boolean().optional(),
      canComment: z.boolean().optional(),
      canAddress: z.boolean().optional(),
      reportFailed: z.boolean().optional(),
      revisionFailed: z.boolean().optional(),
      worktree: z.boolean().optional(),
      activity: z.array(z.object({ text: z.string(), at: z.number() })),
      question: z
        .object({
          text: z.string(),
          id: z.int().optional(),
          suggestions: z.array(z.string()),
          requestType: z.enum(["question", "decision", "materials"]).optional(),
          isOutput: z.literal(true).optional(),
        })
        .optional(),
    }),
  ),
});
export type Board = z.infer<typeof board>;
export type Ticket = Board["tickets"][number];
const current = { current: revision };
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
export const action = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.literal("ticket"),
    current: revision.optional(),
    newGoal: z.string().optional(),
    removedFiles: z.array(z.int().positive()).optional(),
    files: z.array(attachment).max(64).optional(),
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
    files: z.array(attachment).max(64).optional(),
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
  ticketIds: z.array(z.int().positive()).max(12).optional(),
  mentions: mentions.optional(),
});
export const readChat = z.strictObject({
  agentId: id,
  thread: id.optional(),
  fresh: z.boolean().optional(),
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
