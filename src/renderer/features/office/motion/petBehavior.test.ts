import { expect, it } from "vitest";
import { petBehavior, petSeed } from "./petBehavior";

it("lets neighbours blink at their desks and take overlapping breaks independently of roster order", () => {
  const seeds = ["manager", "designer", "editor", "writer", "reviewer"].map(
    petSeed,
  );
  const blinkedAtDesk = new Set<number>();
  const departures: number[] = [];
  let previous = seeds.map(() => false);
  let sharedBreak = false;
  for (let frame = 0; frame < 3600; frame++) {
    const poses = seeds.map((seed) => petBehavior(seed, frame / 30));
    const walking = poses.map((pose) => pose.walkTime !== null);
    if (walking.filter(Boolean).length > 1) sharedBreak = true;
    poses.forEach((pose, index) => {
      if (
        !walking[index] &&
        pose.blink > 0.9 &&
        poses.some((other) => other.blink === 0)
      ) {
        blinkedAtDesk.add(index);
      }
      if (walking[index] && !previous[index]) departures.push(index);
    });
    previous = walking;
  }
  expect(blinkedAtDesk.size).toBe(seeds.length);
  expect(sharedBreak).toBe(true);
  expect(
    departures.some(
      (index, i) => i > 0 && index !== (departures[i - 1]! + 1) % seeds.length,
    ),
  ).toBe(true);
});
