import { useFrame } from "@react-three/fiber";
import { useMemo } from "react";
import { Vector3 } from "three";
import type { OfficeMotion } from "../../motion/officeMotion";
import type { PetInteraction } from "../../petInteraction";

// Keep badge coordinates in the same frame as the instanced pets, outside React's render loop.
export function useLabels(
  motion: OfficeMotion,
  labels: PetInteraction["labels"],
) {
  const point = useMemo(() => new Vector3(), []);
  useFrame(({ camera, size }) => {
    const placed: { x: number; y: number }[] = [];
    for (const [id, button] of labels.current) {
      const pose = motion.actors.get(id)?.pose;
      if (!pose) continue;
      point.set(pose.x, 0.93 + pose.lift, pose.z).project(camera);
      const x = Math.round(((1 + point.x) * size.width) / 2);
      let y = Math.round(((1 - point.y) * size.height) / 2);
      while (
        placed.some((p) => Math.abs(p.x - x) < 112 && Math.abs(p.y - y) < 31)
      )
        y -= 31;
      placed.push({ x, y });
      button.style.setProperty(
        "visibility",
        y < 64 || y > size.height || x < 15 || x > size.width - 15
          ? "hidden"
          : "visible",
      );
      button.style.setProperty(
        "transform",
        "translate3d(" + x + "px," + y + "px,0) translate(-50%,-100%)",
      );
    }
  });
}
