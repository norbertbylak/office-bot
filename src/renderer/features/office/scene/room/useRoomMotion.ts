import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import type { Decoration } from "#shared/office/progress";
import type { Placement } from "../../layout/workshop";
import { createOfficeMotion } from "../../motion/officeMotion";
import { restStops } from "../../layout/furnishings";
import type { PetInteraction } from "../../petInteraction";

function subscribe(onChange: () => void) {
  const media = window.matchMedia("(prefers-reduced-motion: reduce)");
  media.addEventListener("change", onChange);
  document.addEventListener("visibilitychange", onChange);
  return () => {
    media.removeEventListener("change", onChange);
    document.removeEventListener("visibilitychange", onChange);
  };
}

function motionEnabledSnapshot() {
  return (
    !document.hidden &&
    !window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

export function useRoomMotion(
  batches: ReadonlyMap<string, Placement[]>,
  visible: boolean,
  interaction: PetInteraction,
  placed: readonly Decoration[],
) {
  const motionEnabled = useSyncExternalStore(subscribe, motionEnabledSnapshot);
  const active = motionEnabled && visible;
  const simulation = useMemo(() => createOfficeMotion(batches), [batches]);
  const stops = useMemo(() => restStops(placed), [placed]);
  const elapsed = useRef(0);
  useFrame((_, delta) => {
    const step = active ? Math.min(delta, 0.1) : 0;
    elapsed.current += step;
    simulation.update(
      elapsed.current,
      step,
      active,
      interaction.focus,
      interaction.signals,
      stops,
    );
  }, -1);
  const invalidate = useThree((state) => state.invalidate);
  useEffect(() => {
    if (!active) {
      return;
    }
    const timer = window.setInterval(invalidate, 1000 / 30);

    return () => window.clearInterval(timer);
  }, [active, invalidate]);

  return simulation;
}
