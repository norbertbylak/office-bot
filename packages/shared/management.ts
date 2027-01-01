import { z } from "zod";
import type { Office } from "../../src/shared/office/team";
import type { Progress } from "../../src/shared/office/progress";
import type {
  Locations,
  AccessRequest,
} from "../../src/shared/workspace/locations";
import type { WorkBoard } from "../../src/shared/work/board";
import type { Memory } from "../../src/shared/chat/memory";
import type { SharedListing } from "../../src/shared/workspace/files";
import { providerIds } from "../../src/shared/chat/providers";
import { levels } from "../../src/shared/workspace/locations";
import { catalog } from "../../src/shared/office/progress";

export interface Management extends Omit<WorkBoard, "tickets"> {
  revision: string;
  office: Office;
  locations: Locations;
  requests: AccessRequest[];
  progress: Progress;
  projects: string[];
  local: boolean;
}

export interface AgentContext {
  project: string;
  memories: Memory[];
}

export type { SharedListing };

const agentId = z.string().regex(/^[\w-]{1,100}$/);
const provider = z.enum(providerIds);
const level = z.enum(levels);
const profile = z.strictObject({
  name: z.string().trim().min(1).max(60),
  jobTitle: z.string().max(80),
  instructions: z.string().max(8000),
  avatarIndex: z.int().nonnegative(),
});
const address = { agentId, thread: agentId.optional(), project: z.string() };
export const officeRequest = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.enum(["create", "rename", "switch"]),
    name: z
      .string()
      .trim()
      .min(1)
      .max(48)
      .regex(/^[^\r\n\t]+$/),
  }),
  z.strictObject({ type: z.literal("remove") }),
  z.strictObject({
    type: z.literal("language"),
    language: z.enum(["en", "pl"]),
  }),
]);
export type OfficeRequest = z.infer<typeof officeRequest>;

export const managementCommand = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("hire"), id: z.uuid(), profile }),
  z.strictObject({ type: z.literal("editAgent"), agentId, profile }),
  z.strictObject({ type: z.literal("removeAgent"), agentId }),
  z.strictObject({ type: z.literal("selectProvider"), agentId, provider }),
  z.strictObject({
    type: z.literal("selectModel"),
    agentId,
    provider,
    model: z.strictObject({
      id: z.string(),
      effort: z.string(),
      fast: z.boolean(),
    }),
  }),
  z.strictObject({
    type: z.literal("access"),
    change: z.discriminatedUnion("kind", [
      z.strictObject({ kind: z.literal("team"), project: z.string(), level }),
      z.strictObject({
        kind: z.literal("agent"),
        agentId,
        project: z.string(),
        level: level.nullable(),
      }),
      z.strictObject({
        kind: z.literal("execution"),
        agentId: agentId.optional(),
        capability: z.enum(["automatic", "fullAccess"]),
        enabled: z.boolean().nullable(),
      }),
    ]),
  }),
  z.strictObject({
    type: z.literal("decide"),
    id: agentId,
    decision: z.enum(["deny", "once", "always"]),
  }),
  z.strictObject({
    type: z.literal("selectLocation"),
    ...address,
    destination: z.string(),
  }),
  z.strictObject({
    type: z.literal("project"),
    ...address,
    root: z.string().nullable(),
    level,
  }),
  z.strictObject({
    type: z.literal("memory"),
    ...address,
    id: z.int().positive(),
    previous: z.string(),
    text: z.string().nullable(),
  }),
  z.strictObject({
    type: z.literal("retry"),
    agentId,
    thread: agentId,
    id: agentId,
  }),
  z.strictObject({
    type: z.enum(["buy", "place", "store"]),
    item: z.enum(catalog),
  }),
  z.strictObject({ type: z.literal("dismiss") }),
  z.strictObject({
    type: z.literal("viewResult"),
    ticketId: z.int().positive(),
  }),
  z.strictObject({
    type: z.literal("showTicketFolder"),
    id: z.int().positive(),
  }),
  z.strictObject({ type: z.literal("showSharedFolder") }),
  z.strictObject({ type: z.literal("addSharedFiles") }),
]);
export type ManagementCommand = z.infer<typeof managementCommand>;
