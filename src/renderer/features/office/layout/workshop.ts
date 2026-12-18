import type { Office } from "#shared/office/team";
import type { WorkshopTheme } from "./workshopTheme";

type Vector = [number, number, number];

export interface WalkRoute {
  agentId: string;
  dx: number;
  dz: number;
}

export interface Placement {
  walk?: WalkRoute;
  at: Vector;
  yaw: number;
  /** Width, height and depth, or a uniform fit by height. */
  size: Vector | number;
}

const petHeight = 1.15;
const tableHeight = 0.51;
const bayWidth = 7;
const bayDepth = 9.2;
const wallThickness = 0.14;

/** Expanding square. Previously allocated bays keep their world coordinates. */
function bayCell(index: number) {
  const ring = Math.ceil((Math.sqrt(index + 1) - 1) / 2);
  if (!ring) return [0, 0] as const;
  const edge = 2 * ring;
  const distance = (edge + 1) ** 2 - 1 - index;
  if (distance < edge) return [ring - distance, -ring] as const;
  if (distance < 2 * edge) return [-ring, distance - 3 * ring] as const;
  if (distance < 3 * edge) return [distance - 5 * ring, ring] as const;
  return [ring, 7 * ring - distance] as const;
}

function bayOrigin(bay: number) {
  const [column, row] = bayCell(bay);
  return { column, row, x: (column - 0.5) * bayWidth, z: row * bayDepth };
}

export const firstDesk = bayOrigin(0);

export function workshop(
  office: Office,
  theme: WorkshopTheme,
  extraFloor = false,
) {
  const batches = new Map<string, Placement[]>();
  function place(
    model: string,
    at: Vector,
    size: Placement["size"],
    yaw = 0,
    walk?: WalkRoute,
  ) {
    const placements = batches.get(model) ?? [];
    placements.push(walk ? { at, size, yaw, walk } : { at, size, yaw });
    batches.set(model, placements);
  }

  const occupied = new Set(office.assignments.map((a) => a.bay));
  // Keep the walkways between desks after a middle desk is removed.
  const last = Math.max(extraFloor ? 1 : 0, ...occupied);
  const bays = Array.from({ length: last + 1 }, (_, index) => index);
  const cells = new Set(bays.map((bay) => bayCell(bay).join(",")));
  for (const bay of bays) {
    const { column, row, x, z } = bayOrigin(bay);
    place(theme.floor, [x, -0.22, z], [bayWidth, 0.22, bayDepth]);
    if (!cells.has(`${column},${row - 1}`)) {
      place(
        theme.wall,
        [x, 0, z - (bayDepth - wallThickness) / 2],
        [bayWidth, 1.65, wallThickness],
      );
      place(
        theme.shelf,
        [x - bayWidth / 2 + 0.7, 0, z - bayDepth / 2 + 0.35],
        [0.85, 0.64, 0.35],
      );
    }
    if (!cells.has(`${column - 1},${row}`)) {
      place(
        theme.gable,
        [x - (bayWidth - wallThickness) / 2, 0, z],
        [wallThickness, 2.95, bayDepth],
      );
    }
    if (occupied.has(bay))
      place(theme.table, [x, 0, z], [2.85, tableHeight, 1.05]);
  }
  for (const { agent, avatarIndex, bay, slot } of office.assignments) {
    const { x, z } = bayOrigin(bay);
    const side = slot < 2 ? -1 : 1;
    const seatX = x + (slot % 2 === 0 ? -0.85 : 0.85);
    const facing = side < 0 ? 0 : Math.PI;
    place(
      theme.avatars[avatarIndex % theme.avatars.length]!,
      [seatX, 0, z + side * 1.4],
      petHeight,
      facing,
      { agentId: agent.id, dx: slot % 2 === 0 ? -1.45 : 1.45, dz: side * 1.15 },
    );
    place(
      theme.monitor,
      [seatX + 0.24, tableHeight, z + side * 0.12],
      [0.72, 0.49, 0.16],
      facing,
    );
    place(
      theme.keyboard,
      [seatX, tableHeight, z + side * 0.4],
      [0.53, 0.055, 0.17],
      facing,
    );
  }
  return batches;
}
