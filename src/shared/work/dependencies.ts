import type { Ticket } from "./tickets";

type Project = string | null | undefined;
export function sameProject(a: Project, b: Project) {
  const scope = (project: Project) =>
    project?.startsWith("private:") ? null : (project ?? null);
  return scope(a) === scope(b);
}

// Preserve the scope of existing discussions and dependency chains when
// assigning a different worker. Private folders belong to their owners.
export function retainedProject(
  ticket: Ticket | undefined,
  agentId: string | null,
) {
  if (!ticket) return null;
  if (ticket.agentId === agentId) return ticket.project;
  return sameProject(ticket.project, null) ? null : ticket.project;
}

export function referencingTicket(tickets: Ticket[], ids: ReadonlySet<number>) {
  return tickets.find(
    (ticket) =>
      !ids.has(ticket.id) &&
      (ticket.dependsOn?.some((id) => ids.has(id)) ||
        (ticket.followUpOf !== undefined && ids.has(ticket.followUpOf))),
  );
}

export function remainingDependencies(
  ids: readonly number[] = [],
  lookup: (id: number) => Ticket | undefined,
) {
  return ids.filter((id) => lookup(id)?.status !== "done");
}

export function waitingForInputs(
  ticket: Ticket,
  lookup: (id: number) => Ticket | undefined,
) {
  return (
    ticket.status === "todo" &&
    remainingDependencies(ticket.dependsOn, lookup).length > 0
  );
}

// Only To do participates in automatic scheduling. Waiting is a projection,
// so releasing a blocker never revives a deliberately parked backlog item.
export function displayTickets(
  tickets: Ticket[],
  missing?: (id: number) => Ticket,
) {
  const byId = new Map(tickets.map((ticket) => [ticket.id, ticket]));
  return tickets.map((ticket) =>
    waitingForInputs(ticket, (id) => byId.get(id) ?? missing?.(id))
      ? { ...ticket, status: "waiting" }
      : ticket,
  );
}

// Walk reverse edges once. The ticket and its descendants cannot be its inputs.
export function descendants(tickets: Ticket[], id: number) {
  const children = new Map<number, number[]>();
  for (const ticket of tickets) {
    for (const parent of ticket.dependsOn ?? []) {
      const ids = children.get(parent) ?? [];
      ids.push(ticket.id);
      children.set(parent, ids);
    }
  }
  const visited = new Set([id]);
  for (const parent of visited)
    for (const child of children.get(parent) ?? []) visited.add(child);
  return visited;
}
