import type { Ref } from "react";
import type { ScreenPoint } from "./camera";

export interface PetFocus {
  id: string;
  yaw: number;
  pitch: number;
}

export type PickPet = (point: ScreenPoint) => PetFocus | undefined;

export type WorkMotion = "working" | "reading" | "writing" | "retrying";
export interface OfficeSignals {
  work: Map<string, WorkMotion>;
  visits: Map<string, { key: string; host: string }>;
  celebrate: Map<string, string>;
}

export interface PetInteraction {
  signals: OfficeSignals;
  labels: React.RefObject<Map<string, HTMLButtonElement>>;
  picker: Ref<PickPet>;
  focus: PetFocus | undefined;
  refreshHover: () => void;
}
