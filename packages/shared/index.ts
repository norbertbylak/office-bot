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
]);
export type Failure = z.infer<typeof errors>;
export class RemoteError extends Error {
  constructor(readonly reason: Failure) {
    super(reason);
  }
}
export interface Device {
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
  threads: z.array(
    z.object({ id, agentId: id, title: z.string(), preview: z.string() }),
  ),
  waiting: z.number(),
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
const mention = z.strictObject({
  start: z.int().nonnegative(),
  agentId: id,
  name: z.string().min(1),
});
const files = z.array(z.object({ id: z.int(), name: z.string() }));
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
  statuses: z.array(z.object({ id, label: z.string() })),
  tickets: z.array(
    revision.strip().extend({
      title: z.string(),
      description: z.string(),
      agentId: z.string().nullable(),
      status: id,
      position: z.number(),
      editable: z.boolean(),
      activity: z.array(z.union([answered, entry])),
      question: question.optional(),
      canMessage: z.boolean().optional(),
      canResume: z.boolean().optional(),
      approval: z.boolean().optional(),
      outputVersion: z.int().optional(),
      files: files.optional(),
      report: report.nullish(),
      creatorId: id.nullish(),
      reason: z.string().optional(),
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
    draft: z.strictObject({
      title: z.string(),
      description: z.string(),
      agentId: id.nullable(),
      status: id,
    }),
  }),
  z.strictObject({
    type: z.literal("comment"),
    ...current,
    text: z.string(),
    position: z.int().nonnegative(),
    mentions: z.array(mention).optional(),
    recipientId: id.optional(),
  }),
  z.strictObject({
    type: z.literal("answerTicket"),
    ...current,
    reply: z.strictObject({
      choice: z.string().nullable(),
      comment: z.string(),
    }),
  }),
  z.strictObject({
    type: z.literal("queue"),
    tickets: z.array(revision).length(1),
  }),
  z.strictObject({ type: z.literal("pauseTicket"), ...current }),
  z.strictObject({ type: z.literal("resumeTicket"), ...current }),
]);
export type Action = z.infer<typeof action>;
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
export const message = z.strictObject({
  agentId: id,
  thread: id,
  locationId: id,
  id,
  text: z.string().max(20000),
  file: attachment.optional(),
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
