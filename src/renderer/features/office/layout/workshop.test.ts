import { expect, it } from "vitest";
import {
  changeOffice,
  createOffice,
  withoutAgent,
  type Office,
} from "#shared/office/team";
import { workshop } from "./workshop";
import { workshopTheme } from "./workshopTheme";

it("keeps all 50 tables separate and preserves their positions across a model change", () => {
  let office: Office = { teams: ["studio"], assignments: [] };
  for (let n = 0; n < 200; n++) {
    office = changeOffice(office, {
      type: "addAgent",
      teamId: "studio",
      agent: { id: String(n), name: String(n) },
    });
  }
  const plan = workshop(office, workshopTheme);
  const tables = plan.get(workshopTheme.table)!;
  expect(new Set(tables.map((table) => table.at.join(","))).size).toBe(50);
  expect(plan.get(workshopTheme.monitor)).toHaveLength(200);
  const alternate = workshop(office, {
    ...workshopTheme,
    table: "alternate-table",
    avatars: ["alternate-avatar"],
  });
  expect(alternate.get("alternate-table")).toEqual(tables);
  expect(alternate.get("alternate-avatar")).toHaveLength(200);
});

it("leaves a pet-wide route behind occupied seats and along the gable", () => {
  let office: Office = { teams: ["studio"], assignments: [] };
  for (let n = 0; n < 16; n++) {
    office = changeOffice(office, {
      type: "addAgent",
      teamId: "studio",
      agent: { id: String(n), name: String(n) },
    });
  }
  const plan = workshop(office, workshopTheme);
  // A 1.58-wide circle encloses every bundled pet at its standing height, at any yaw.
  const radius = 0.79;
  const pets = workshopTheme.avatars.flatMap((model) => plan.get(model) ?? []);
  const rear = plan.get(workshopTheme.wall)![0]!;
  const gable = plan.get(workshopTheme.gable)![0]!;
  const shelf = plan.get(workshopTheme.shelf)![0]!;
  const tables = plan.get(workshopTheme.table)!;
  const firstTable = tables[0]!;
  const desksidePets = pets.filter(
    (p) =>
      Math.abs(p.at[0] - firstTable.at[0]) < 1 &&
      Math.abs(p.at[2] - firstTable.at[2]) < 2,
  );

  expect(desksidePets).toHaveLength(4);
  expect(desksidePets.map((p) => p.size)).toEqual([1.15, 1.15, 1.15, 1.15]);
  if (
    !Array.isArray(shelf.size) ||
    !Array.isArray(gable.size) ||
    !Array.isArray(rear.size) ||
    !Array.isArray(firstTable.size)
  )
    throw new Error("Expected fitted furniture");
  const [, tabletopHeight] = firstTable.size;
  expect(tabletopHeight).toBeLessThan(1.15 / 2);
  const rearObstacle = Math.max(
    rear.at[2] + rear.size[2] / 2,
    shelf.at[2] + shelf.size[2] / 2,
  );
  const leftObstacle = gable.at[0] + gable.size[0] / 2;
  for (const pet of desksidePets) {
    expect(pet.at[2] - radius - rearObstacle).toBeGreaterThan(2 * radius);
    expect(pet.at[0] - radius - leftObstacle).toBeGreaterThan(2 * radius);
    expect(Math.abs(pet.at[2] - firstTable.at[2]) - radius).toBeGreaterThan(
      firstTable.size[2] / 2,
    );
  }
  const secondTable = tables[1]!;
  const gapBetweenTables =
    secondTable.at[0] - firstTable.at[0] - firstTable.size[0];
  expect(gapBetweenTables).toBeGreaterThan(4 * radius);
  for (const a of pets) {
    for (const b of pets) {
      if (a !== b)
        expect(
          Math.hypot(a.at[0] - b.at[0], a.at[2] - b.at[2]),
        ).toBeGreaterThan(2 * radius);
    }
  }
  for (const model of [workshopTheme.monitor, workshopTheme.keyboard]) {
    expect(
      plan.get(model)!.every((item) => item.at[1] === tabletopHeight),
    ).toBe(true);
  }
});

it("keeps the floor under decorations when the last agent at the second desk leaves", () => {
  let office = createOffice();
  for (let n = 1; n <= 4; n++) {
    office = changeOffice(office, {
      type: "addAgent",
      agent: { id: String(n), name: String(n) },
      teamId: "left",
    });
  }
  const smaller = withoutAgent(office, "4");
  const plan = workshop(smaller, workshopTheme, true);
  expect(plan.get(workshopTheme.floor)).toEqual(
    workshop(office, workshopTheme).get(workshopTheme.floor),
  );
  expect(plan.get(workshopTheme.table)).toHaveLength(1);
  expect(plan.get(workshopTheme.monitor)).toHaveLength(4);
  expect(
    workshop(smaller, workshopTheme).get(workshopTheme.floor),
  ).toHaveLength(1);
});
