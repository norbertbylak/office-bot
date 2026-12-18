import { isDeepStrictEqual } from "node:util";
import { descendants, sameProject } from "#shared/work/dependencies";
import { ticketLimits, type Ticket } from "#shared/work/tickets";
import type { WorkAnswer } from "#shared/work/board";
import type { TicketRecords } from "../records";

// A correction can only replace a broken step reference or remove one edge
// from the detected cycle. A valid prerequisite is never optional.
export class InvalidPlan extends Error {
  constructor(
    message: string,
    readonly broken: ReadonlyMap<number, string>,
  ) {
    super(message);
  }
  permits(index: number, key: string) {
    return this.broken.get(index) === key.toLowerCase();
  }
}

type Proposal = NonNullable<WorkAnswer["tickets"]>[number];

// Resolve positions against the original response, even when a prerequisite
// appears later. TASK references can only name records that already exist.
export function planOrder(
  drafts: Proposal[],
  records: TicketRecords,
  project: string,
) {
  if (drafts.length > ticketLimits.proposals)
    throw new Error("Too many tickets");
  const order: number[] = [];
  const active = new Set<number>();
  const visited = new Set<number>();
  const links = drafts.map((draft, index) => {
    const after = draft.after ?? [];
    if (!Array.isArray(after) || after.length > ticketLimits.proposals)
      throw new Error("Invalid dependencies at step-" + (index + 1));
    return after.map((key) => {
      const match = /^(step|task)-([1-9]\d*)$/i.exec(key);
      const n = Number(match?.[2]);
      if (!match || !Number.isSafeInteger(n))
        throw new Error("Invalid reference at step-" + (index + 1));
      if (match[1]!.toLowerCase() === "step") {
        if (n > drafts.length)
          throw new InvalidPlan(
            "Unknown step-" + n,
            new Map([[index, key.toLowerCase()]]),
          );
        return { step: n - 1 };
      }
      const ticket = records.find(n);
      if (!ticket || ticket.approval || !sameProject(ticket.project, project))
        throw new Error("Unavailable TASK-" + n);
      return { id: n };
    });
  });
  function visit(index: number) {
    if (visited.has(index)) return;
    if (active.has(index)) {
      const path = Array.from(active);
      const cycle = path.slice(path.indexOf(index));
      const broken = new Map(
        cycle.map((step, i) => [step, "step-" + ((cycle[i + 1] ?? index) + 1)]),
      );
      throw new InvalidPlan("Cycle at step-" + (index + 1), broken);
    }
    active.add(index);
    for (const link of links[index]!) {
      if (link.step !== undefined) visit(link.step);
    }
    active.delete(index);
    visited.add(index);
    order.push(index);
  }
  drafts.forEach((_, index) => visit(index));
  return order.map((index) => ({
    index,
    draft: drafts[index]!,
    dependencies: (ids: number[]) => [
      ...new Set(links[index]!.map((link) => link.id ?? ids[link.step]!)),
    ],
  }));
}

export function validateDependencies(
  records: TicketRecords,
  draft: { project: string | null; dependsOn: number[]; status: string },
  current?: Ticket,
) {
  const { project, dependsOn, status } = draft;
  if (new Set(dependsOn).size !== dependsOn.length)
    throw new Error("Duplicate dependency");
  if (current) {
    const graph = records.list();
    const forbidden = descendants(graph, current.id);
    if (dependsOn.some((id) => forbidden.has(id)))
      throw new Error("Cyclic dependency");
    if (forbidden.size > 1 && !sameProject(current.project, project))
      throw new Error("Cannot move a dependency to another project");
  }
  for (const id of dependsOn) {
    const parent = records.get(id);
    if (parent.approval || !sameProject(project, parent.project))
      throw new Error("Invalid dependency");
    if (status === "done" && parent.status !== "done")
      throw new Error("Unfinished dependency");
  }
}

export function completedInputs(records: TicketRecords, ticket: Ticket) {
  const inputs = ticket.dependsOn?.map((id) => records.get(id)) ?? [];
  return inputs.every(
    (input) =>
      input.status === "done" && sameProject(ticket.project, input.project),
  )
    ? inputs
    : null;
}

// Comments and report delivery can change independently of the work being used.
const inputFields = [
  "status",
  "completedAt",
  "resultTurn",
  "title",
  "description",
  "agentId",
  "project",
  "dependsOn",
  "files",
] as const;

export function inputChanged(input: Ticket, current: Ticket) {
  return inputFields.some(
    (field) => !isDeepStrictEqual(input[field], current[field]),
  );
}
