import type { RestStop } from "../layout/furnishings";
import type { Placement } from "../layout/workshop";
import { turnTowards } from "./petWalk";

interface Point {
  x: number;
  z: number;
}
interface Visit extends Point {
  kind: "visit";
  host: string;
  yaw: number;
}
interface Segment {
  from: Point;
  to: Point;
  start: number;
  end: number;
  yaw: number;
  previousYaw: number;
}

function aisle(desk: Placement) {
  return { x: desk.at[0], z: desk.at[2] + Math.sign(desk.walk!.dz) * 1.25 };
}

export function guestSpot(host: Placement, agentId: string): Visit {
  const lane = aisle(host);
  const x = lane.x - Math.sign(host.walk!.dz) * 0.54;
  return {
    x,
    z: lane.z,
    yaw: Math.atan2(lane.x - x, host.at[2] - lane.z),
    kind: "visit",
    host: agentId,
  };
}

// A short round trip, independent of the lifetime of the underlying request.
// Walk along the rows behind the desks, crossing at the end of a table.
export function planTrip(desk: Placement, target: RestStop | Visit) {
  const home = { x: desk.at[0], z: desk.at[2] };
  const lane = aisle(desk);
  const corners: Point[] = [home, lane];
  if (Math.abs(lane.z - target.z) > 0.25) {
    const x =
      target.kind === "sofa" ? -5.7 : home.x + Math.sign(desk.walk!.dx) * 1.5;
    corners.push({ x, z: lane.z }, { x, z: target.z });
  }
  corners.push(target);
  const route: Segment[] = [];
  let elapsed = 0;
  let previousYaw = desk.yaw;
  function walk(from: Point, to: Point) {
    const distance = Math.hypot(to.x - from.x, to.z - from.z);
    if (distance < 0.01) return;
    const yaw = Math.atan2(to.x - from.x, to.z - from.z);
    const end = elapsed + distance / 2.65;
    route.push({ from, to, start: elapsed, end, yaw, previousYaw });
    previousYaw = yaw;
    elapsed = end;
  }
  for (let i = 1; i < corners.length; i++) walk(corners[i - 1]!, corners[i]!);
  const arrival = elapsed;
  const entryYaw = previousYaw;
  elapsed += target.kind === "visit" ? 1.85 : 2.6;
  const departure = elapsed;
  previousYaw = target.yaw;
  for (let i = corners.length - 1; i > 0; i--)
    walk(corners[i]!, corners[i - 1]!);
  return {
    route,
    target,
    arrival,
    departure,
    entryYaw,
    elapsed: 0,
    duration: elapsed,
  };
}
export type Trip = ReturnType<typeof planTrip>;

export function atDestination({ elapsed, arrival, departure }: Trip) {
  return elapsed >= arrival && elapsed < departure;
}

export function tripPose(trip: Trip) {
  const { elapsed, arrival, departure, entryYaw, target } = trip;
  if (atDestination(trip)) {
    const time = elapsed - arrival;
    const blend = Math.min(1, time * 4, (departure - elapsed) * 4);
    const sit = target.kind === "sofa";
    return {
      x: target.x,
      z: target.z,
      yaw: turnTowards(entryYaw, target.yaw, Math.min(1, time * 4)),
      pitch:
        blend *
        (sit
          ? -0.18
          : target.kind === "aquarium"
            ? -0.09
            : 0.12 * Math.sin(time * 6)),
      lift: sit
        ? 0.36 * blend
        : target.kind === "visit"
          ? 0.06 * Math.abs(Math.sin(time * 5))
          : 0,
      moving: false,
      gaitTime: null,
      atDesk: false,
    };
  }
  const segment = trip.route.find((s) => elapsed < s.end) ?? trip.route.at(-1)!;
  const { from, to, start, end, yaw, previousYaw } = segment;
  const part = (elapsed - start) / (end - start);
  return {
    x: from.x + (to.x - from.x) * part,
    z: from.z + (to.z - from.z) * part,
    yaw: turnTowards(previousYaw, yaw, Math.min(1, (elapsed - start) * 5)),
    pitch: 0,
    lift: 0,
    moving: true,
    gaitTime: elapsed,
    atDesk: false,
  };
}
