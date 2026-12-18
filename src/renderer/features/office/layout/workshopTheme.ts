import { avatarModels } from "#shared/office/avatars";
export interface WorkshopTheme {
  floor: string;
  wall: string;
  gable: string;
  shelf: string;
  table: string;
  monitor: string;
  keyboard: string;
  plant: string;
  avatars: readonly [string, ...string[]];
}

export const workshopTheme = {
  floor: "floorFull",
  wall: "barnSide",
  gable: "barnGable",
  shelf: "bookcaseOpenLow",
  table: "tableCross",
  monitor: "computerScreen",
  keyboard: "computerKeyboard",
  plant: "pottedPlant",
  avatars: avatarModels,
} as const satisfies WorkshopTheme;
