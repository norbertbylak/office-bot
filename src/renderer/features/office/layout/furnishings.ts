import type { Decoration } from "#shared/office/progress";

type Spot = { x: number; z: number };
interface Fixture extends Spot {
  stop?: Spot;
}

// Coordinates in the two original bays. Stops are on the aisle side.
export const fixtures: Record<Decoration, Fixture> = {
  plant: { x: -1.55, z: 3.85, stop: { x: -1.55, z: 2.55 } },
  rug: { x: 0.6, z: 2.35 },
  lamp: { x: -1.45, z: -3.9 },
  coffee: { x: -3.7, z: -3.94, stop: { x: -3.7, z: -2.55 } },
  sofa: { x: -6.32, z: 0.1, stop: { x: -6.06, z: 0.12 } },
  aquarium: { x: 2.45, z: -3.88, stop: { x: 2.45, z: -2.54 } },
};

export interface RestStop extends Spot {
  kind: Decoration;
  yaw: number;
}

export function restStops(placed: readonly Decoration[]): RestStop[] {
  return placed.flatMap((item) => {
    const { x, z, stop } = fixtures[item];
    if (!stop) return [];
    return [
      {
        ...stop,
        kind: item,
        yaw: item === "sofa" ? 1.28 : Math.atan2(x - stop.x, z - stop.z),
      },
    ];
  });
}
