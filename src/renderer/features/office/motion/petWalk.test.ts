import { expect, it } from "vitest";
import { changeOffice, type Office } from "#shared/office/team";
import { workshop } from "../layout/workshop";
import { workshopTheme } from "../layout/workshopTheme";
import { walkDuration, walkPose } from "./petWalk";

it("keeps every desk walk clear of seated neighbours and returns to the original pose", () => {
  let office: Office = { teams: ["office"], assignments: [] };
  for (let index = 0; index < 16; index++) {
    office = changeOffice(office, {
      type: "addAgent",
      teamId: "office",
      agent: { id: String(index), name: String(index) },
    });
  }
  const plan = workshop(office, workshopTheme);
  const pets = workshopTheme.avatars.flatMap((model) => plan.get(model) ?? []);
  expect(pets).toHaveLength(16);
  for (const pet of pets) {
    const route = pet.walk!;
    const end = walkPose(walkDuration + 1, pet.yaw, route);
    expect(end.progress).toBe(0);
    expect(end.walking).toBe(false);
    expect(Math.cos(end.yaw - pet.yaw)).toBeCloseTo(1);
    let farthest = 0;
    for (let time = 0; time <= walkDuration; time += 0.1) {
      const pose = walkPose(time, pet.yaw, route);
      const x = pet.at[0] + route.dx * pose.progress;
      const z = pet.at[2] + route.dz * pose.progress;
      farthest = Math.max(farthest, Math.hypot(x - pet.at[0], z - pet.at[2]));
      for (const other of pets) {
        if (other !== pet)
          expect(Math.hypot(x - other.at[0], z - other.at[2])).toBeGreaterThan(
            1.58,
          );
      }
    }
    expect(farthest).toBeGreaterThan(1.58);
  }
});
