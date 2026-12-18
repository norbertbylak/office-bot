import type { OfficeMotion } from "../../motion/officeMotion";
import type { OfficeSignals } from "../../petInteraction";

interface LightProps {
  signals: OfficeSignals;
  motion: OfficeMotion;
}

export function DeskLights({ signals, motion }: LightProps) {
  return Array.from(signals.work, ([id, kind]) => {
    const home = motion.actors.get(id)?.home;
    if (!home) {
      return null;
    }
    const color = kind === "retrying" ? "#ffc783" : "#8ff5da";

    return (
      <group key={id} position={home.at} rotation-y={home.yaw}>
        <pointLight
          position={[home.yaw === 0 ? 0.24 : -0.24, 0.85, 0.86]}
          color={color}
          intensity={0.85}
          distance={1.05}
          decay={2}
        />
      </group>
    );
  });
}
