import { officeOwnerId } from "#shared/office/team";
import { sameProject } from "#shared/work/dependencies";
import {
  ticketLimits,
  type Ticket,
  type TicketDraft,
} from "#shared/work/tickets";
import { privateSpace } from "#shared/workspace/locations";
import type { Revision } from "#shared/work/revision";

export type TicketSelection = ReadonlyMap<string, Ticket>;
export type CompletionEdit = Pick<
  TicketDraft,
  | "title"
  | "description"
  | "status"
  | "mentions"
  | "goalId"
  | "agentId"
  | "project"
>;
export interface TicketSave {
  draft: TicketDraft;
  current?: Revision;
  newGoal?: string;
}

export type TicketChanges =
  | { kind: "goal"; name: string }
  | { kind: "update"; items: (TicketSave & { current: Ticket })[] }
  | { kind: "delete"; items: Ticket[] };

export class TicketConflict extends Error {}
export class LinkedTicket extends Error {}

export function selectTickets(selection: TicketSelection, keys: string[]) {
  if (
    !keys.length ||
    keys.length > ticketLimits.proposals ||
    new Set(keys).size !== keys.length
  )
    throw new TicketConflict();
  return keys.map((key) => {
    const ticket = selection.get(key);
    if (!ticket) throw new TicketConflict();
    return ticket;
  });
}

interface TicketPatch {
  title: string | null;
  description: string | null;
  agentId: string | null;
  status: string | null;
  goal: string | null;
}

export function patchTicket(ticket: Ticket, patch: TicketPatch) {
  const agentId =
    patch.agentId === "unassigned" ? null : (patch.agentId ?? ticket.agentId);
  // Personal assignments follow the new worker, never their currently open project.
  const project =
    agentId !== ticket.agentId && sameProject(ticket.project, null)
      ? agentId && agentId !== officeOwnerId
        ? privateSpace(agentId)
        : null
      : ticket.project;
  return {
    current: ticket,
    ...(patch.goal && { newGoal: patch.goal }),
    draft: {
      project,
      agentId,
      goalId: patch.goal === "" ? null : ticket.goalId,
      title: patch.title ?? ticket.title,
      description: patch.description ?? ticket.description,
      mentions:
        patch.description === null || patch.description === ticket.description
          ? ticket.mentions
          : undefined,
      // A running ticket can only be edited as part of its own completion.
      status:
        patch.status ?? (ticket.status === "running" ? "done" : ticket.status),
      dependsOn: ticket.dependsOn ?? [],
    },
  };
}
