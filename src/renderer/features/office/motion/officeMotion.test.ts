import { expect, it } from "vitest";
import type { Placement } from "../layout/workshop";
import { createOfficeMotion } from "./officeMotion";

function desk(id: string, x: number, z: number): Placement {
  return {
    at: [x, 0, z],
    yaw: 0,
    size: 1,
    walk: { agentId: id, dx: 0, dz: 0.8 },
  };
}

it("tracks a passing pet on the correct side across species and relaxes after it leaves", () => {
  for (const side of [-1, 1]) {
    const room = createOfficeMotion(
      new Map([
        ["cat", [desk("observer", 0, 0), desk("far", 12, 0)]],
        ["bunny", [desk("passer", side * 2, 0.5)]],
      ]),
    );
    const observer = room.actors.get("observer")!;
    let noticed = false;
    let relaxed = false;
    let peakEyes = 0;
    for (let frame = 0; frame < 3600; frame++) {
      room.update(frame / 30, 1 / 30, true);
      peakEyes = Math.max(peakEyes, Math.abs(observer.eyes));
      if (observer.attention * side > 0.55) noticed = true;
      if (
        noticed &&
        observer.pose.atDesk &&
        Math.abs(observer.attention) < 0.01
      )
        relaxed = true;
    }
    expect(noticed && relaxed).toBe(true);
    expect(peakEyes).toBeLessThanOrEqual(0.18);
    expect(room.actors.get("far")!.attention).toBe(0);
    room.update(120, 0, false);
    expect(observer.eyes).toBe(0);
  }
});

it("settles smoothly at a new desk angle and holds it until the next departure", () => {
  const room = createOfficeMotion(new Map([["cat", [desk("resident", 0, 0)]]]));
  const resident = room.actors.get("resident")!;
  const angles = new Set<number>();
  let previous = resident.pose;
  for (let frame = 1; frame < 30 * 300; frame++) {
    room.update(frame / 30, 1 / 30, true);
    const current = resident.pose;
    if (current.atDesk) {
      angles.add(current.yaw);
      expect(Math.abs(current.yaw)).toBeLessThanOrEqual(0.23);
      if (previous.atDesk && frame > 1) expect(current.yaw).toBe(previous.yaw);
      if (!previous.atDesk)
        expect(Math.cos(previous.yaw - current.yaw)).toBeGreaterThan(0.999);
    }
    previous = current;
  }
  expect(angles.size).toBeGreaterThan(2);
  expect(Math.min(...angles)).toBeLessThan(0);
  expect(Math.max(...angles)).toBeGreaterThan(0);
});

it("interrupts a walk to face the viewer, holds eye contact and resumes at the same spot", () => {
  const desks = new Map([["cat", [desk("resident", 2, 1)]]]);
  const room = createOfficeMotion(desks);
  const actor = room.actors.get("resident")!;
  const step = 1 / 30;
  let time = 0;
  while (!actor.pose.moving && time < 90)
    room.update((time += step), step, true);
  expect(actor.pose.moving).toBe(true);
  const { x, z, yaw } = actor.pose;
  const viewer = { id: "resident", yaw: yaw + 2.4, pitch: -0.55 };
  for (let frame = 0; frame < 300; frame++) {
    room.update((time += step), step, true, viewer);
    expect(actor.pose.x).toBeCloseTo(x, 8);
    expect(actor.pose.z).toBeCloseTo(z, 8);
    expect(actor.pose.gaitTime).toBeNull();
    if (frame === 0)
      expect(Math.cos(actor.pose.yaw - yaw)).toBeGreaterThan(0.99);
  }
  expect(Math.cos(actor.pose.yaw - viewer.yaw)).toBeCloseTo(1);
  expect(actor.pose.pitch).toBeCloseTo(viewer.pitch);
  expect(actor.eyes).toBeCloseTo(0);
  for (let frame = 0; frame < 14; frame++) {
    room.update((time += step), step, true);
    expect(actor.pose.x).toBeCloseTo(x, 8);
    expect(actor.pose.z).toBeCloseTo(z, 8);
  }
  room.update((time += step), step, true);
  expect(actor.pose.pitch).toBe(0);
  expect(actor.pose.moving).toBe(true);
  expect(Math.abs(actor.pose.z - z)).toBeGreaterThan(0);
  expect(Math.abs(actor.pose.z - z)).toBeLessThan(0.03);
});
