import { expect, it } from "vitest";
import { restStops } from "../layout/furnishings";
import type { Placement } from "../layout/workshop";
import { createOfficeMotion } from "./officeMotion";
import type { OfficeSignals } from "../petInteraction";

function desk(agentId: string, x: number): Placement {
  return {
    at: [x, 0, -1.4],
    yaw: 0,
    size: 1.15,
    walk: { agentId, dx: 1.45, dz: -1.15 },
  };
}
function office() {
  const signals: OfficeSignals = {
    work: new Map(),
    visits: new Map(),
    celebrate: new Map(),
  };
  const room = createOfficeMotion(
    new Map([["bunny", [desk("ada", -2.65), desk("mira", 4.35)]]]),
  );
  const visitor = room.actors.get("ada")!;
  return { room, visitor, signals };
}

it("finishes a short visit across desks even after the guest starts another ticket", () => {
  const { room, visitor, signals } = office();
  signals.visits.set("ada", { key: "1", host: "mira" });
  room.update(0, 0, true, undefined, signals);
  signals.visits.clear();
  signals.work.set("ada", "writing");
  let met = false;
  for (let i = 1; i <= 270; i++) {
    room.update(i / 30, 1 / 30, true, undefined, signals);
    const host = room.actors.get("mira")!;
    if (visitor.pose.x > 4 && Math.cos(host.pose.yaw) < -0.85) met = true;
  }
  expect(met).toBe(true);
  expect(visitor.trip).toBeNull();
  expect(visitor.pose.x).toBeCloseTo(-2.65);
  expect(visitor.pose.typing).not.toBe(0);
});

it("brings a resting advisor back to meet a visitor", () => {
  const { room, visitor, signals } = office();
  const stops = restStops(["coffee"]);
  room.update(8, 0.01, true, undefined, signals, stops);
  expect(visitor.trip?.target.kind).toBe("coffee");
  signals.work.set("ada", "reading");
  signals.visits.set("mira", { key: "1", host: "ada" });
  room.update(8.1, 0.1, true, undefined, signals, stops);
  expect(visitor.pose.atDesk).toBe(true);
  expect(room.actors.get("mira")?.trip?.target).toMatchObject({
    kind: "visit",
    host: "ada",
  });
});

it("stops furnishing effects as soon as the resting pet leaves", () => {
  const { room, signals } = office();
  const stops = restStops(["coffee"]);
  room.update(8, 0, true, undefined, signals, stops);
  expect(room.restingAt("coffee")).toBe(false);
  for (let i = 1; i <= 20; i++)
    room.update(8 + i / 10, 0.1, true, undefined, signals, stops);
  expect(room.restingAt("coffee")).toBe(true);
  room.update(10.1, 0.1, true, undefined, signals, []);
  expect(room.restingAt("coffee")).toBe(false);
});

it("keeps resting pets off busy desks and skips trips with reduced motion", () => {
  const { room, visitor, signals } = office();
  signals.work.set("mira", "reading");
  const stops = restStops(["sofa", "coffee", "aquarium"]);
  room.update(8, 0.01, true, undefined, signals, stops);
  expect(visitor.trip?.target.kind).toBe("sofa");
  expect(room.actors.get("mira")?.trip).toBeNull();
  room.update(9, 0, false, undefined, signals, stops);
  expect(visitor.trip).toBeNull();
  expect(visitor.pose.lift).toBe(0);
});
