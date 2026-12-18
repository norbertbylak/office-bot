import { useFrame } from "@react-three/fiber";
import { useRef } from "react";
import type { Group } from "three";
import type { Decoration } from "#shared/office/progress";
import { fixtures } from "../../layout/furnishings";
import { workshopTheme } from "../../layout/workshopTheme";
import type { OfficeMotion } from "../../motion/officeMotion";
import { ModelBatch } from "./ModelBatch";

type V = [number, number, number];
interface BlockProps {
  at: V;
  size: V;
  color: string;
  glow?: boolean;
}

export function Block({ at, size, color, glow }: BlockProps) {
  return (
    <mesh position={at} castShadow={!glow} receiveShadow={!glow}>
      <boxGeometry args={size} />
      {glow ? (
        <meshBasicMaterial color={color} />
      ) : (
        <meshStandardMaterial color={color} />
      )}
    </mesh>
  );
}

function Sofa() {
  return (
    <group rotation-y={Math.PI / 2}>
      <Block at={[0, 0.2, 0]} size={[2.18, 0.32, 0.96]} color="#754936" />
      <Block at={[0, 0.65, -0.41]} size={[2.33, 0.89, 0.29]} color="#397679" />
      {[-1, 1].map((side) => (
        <group key={side}>
          <Block
            at={[side * 1.07, 0.48, 0.06]}
            size={[0.26, 0.64, 1.05]}
            color="#549a92"
          />
          <Block
            at={[side * 0.47, 0.36, 0.15]}
            size={[0.92, 0.19, 0.84]}
            color="#81c6b3"
          />
          <group
            position={[side * 0.68, 0.68, -0.02]}
            rotation={[0.22, 0, -0.19 * side]}
          >
            <Block
              at={[0, 0, 0]}
              size={[0.44, 0.44, 0.22]}
              color={side > 0 ? "#ffb96a" : "#ffdfb6"}
            />
          </group>
        </group>
      ))}
    </group>
  );
}

function Rug() {
  return (
    <group scale={[1.62, 1, 1]}>
      {["#9a493b", "#ffdc9c", "#d87752", "#e78a64"].map((color, index) => (
        <mesh key={color} position-y={0.009 + 0.006 * index} receiveShadow>
          <cylinderGeometry
            args={[1.28 - index * 0.09, 1.28 - index * 0.09, 0.012, 32]}
          />
          <meshStandardMaterial color={color} />
        </mesh>
      ))}
      {Array.from({ length: 8 }, (_, i) => (
        <group key={i} rotation-y={(i * Math.PI) / 4}>
          <mesh
            position={[0, 0.037, 0.75]}
            rotation-y={Math.PI / 4}
            receiveShadow
          >
            <boxGeometry args={[0.19, 0.01, 0.19]} />
            <meshStandardMaterial color="#ffdaa1" />
          </mesh>
        </group>
      ))}
    </group>
  );
}

function Lamp() {
  return (
    <>
      <Block at={[0, 0.07, 0]} size={[0.53, 0.14, 0.53]} color="#824737" />
      <Block at={[0, 0.8, 0]} size={[0.09, 1.48, 0.09]} color="#b77940" />
      <mesh position-y={1.63} rotation-y={Math.PI / 8}>
        <cylinderGeometry args={[0.32, 0.52, 0.62, 8]} />
        <meshStandardMaterial
          color="#ffca78"
          emissive="#ffb452"
          emissiveIntensity={0.7}
        />
      </mesh>
      <Block at={[0, 1.97, 0]} size={[0.11, 0.09, 0.11]} color="#a36737" />
      <pointLight
        position={[0, 1.26, 0.22]}
        color="#ffb24c"
        distance={3.5}
        intensity={3.6}
      />
    </>
  );
}

function Cabinet({ width }: { width: number }) {
  return (
    <>
      <Block at={[0, 0.38, 0]} size={[width, 0.76, 0.68]} color="#af6940" />
      <Block
        at={[0, 0.78, 0]}
        size={[width + 0.12, 0.1, 0.8]}
        color="#f0be82"
      />
      {[-1, 1].map((side) => (
        <group key={side}>
          <Block
            at={[(side * width) / 4, 0.4, 0.348]}
            size={[width / 2 - 0.045, 0.59, 0.04]}
            color="#ce8b59"
          />
          <Block
            at={[side * 0.12, 0.47, 0.38]}
            size={[0.075, 0.075, 0.06]}
            color="#ffda82"
          />
        </group>
      ))}
    </>
  );
}

function Coffee() {
  return (
    <>
      <Cabinet width={1.52} />
      <Block
        at={[-0.2, 1.19, -0.09]}
        size={[0.83, 0.72, 0.49]}
        color="#974637"
      />
      <Block at={[-0.2, 1.32, 0.12]} size={[0.9, 0.46, 0.35]} color="#eb805e" />
      <Block at={[-0.2, 1.25, 0.3]} size={[0.61, 0.24, 0.04]} color="#442e2b" />
      <Block
        at={[-0.2, 1.44, 0.32]}
        size={[0.11, 0.06, 0.03]}
        color="#8ef0c2"
        glow
      />
      <Block
        at={[-0.2, 0.86, 0.24]}
        size={[0.85, 0.055, 0.32]}
        color="#50383b"
      />
      <Block
        at={[-0.2, 0.99, 0.26]}
        size={[0.21, 0.21, 0.21]}
        color="#fff4e0"
      />
      <Block at={[-0.07, 1, 0.28]} size={[0.09, 0.09, 0.05]} color="#fff4e0" />
      <Block at={[0.48, 1.025, 0]} size={[0.29, 0.4, 0.3]} color="#66443a" />
      <Block at={[0.48, 1.23, 0]} size={[0.32, 0.05, 0.33]} color="#ffd497" />
    </>
  );
}

function Aquarium({ motion }: { motion: OfficeMotion }) {
  const school = useRef<Group>(null);
  useFrame(() => {
    if (!school.current) {
      return;
    }
    school.current.position.x = 0.36 * Math.sin(motion.clock * 1.3);
    school.current.position.y = 0.05 * Math.cos(motion.clock * 3);
    school.current.scale.x = Math.cos(motion.clock * 1.3) > 0 ? 1 : -1;
  });

  return (
    <>
      <Cabinet width={2.15} />
      <Block at={[0, 1.35, -0.32]} size={[2, 1, 0.07]} color="#267d99" />
      <Block at={[0, 1.89, 0]} size={[2.16, 0.15, 0.79]} color="#234455" />
      <Block at={[0, 0.89, 0]} size={[2, 0.12, 0.63]} color="#fee39d" />
      <mesh position-y={1.35}>
        <boxGeometry args={[2.04, 1, 0.7]} />
        <meshBasicMaterial
          color="#59e3fb"
          transparent
          opacity={0.25}
          depthWrite={false}
        />
      </mesh>
      {[-0.85, -0.68, 0.81].map((x, i) => (
        <Block
          key={x}
          at={[x, 1.09, -0.06]}
          size={[0.13, i === 1 ? 0.36 : 0.72, 0.12]}
          color="#5ae7a7"
        />
      ))}
      <group ref={school}>
        {[-1, 1].map((dir) => (
          <group key={dir} position={[dir * 0.26, 1.35 + dir * 0.14, 0.12]}>
            <Block
              at={[0, 0, 0]}
              size={[0.28, 0.17, 0.1]}
              color={dir > 0 ? "#ff9445" : "#ffe076"}
              glow
            />
            <Block
              at={[-0.18, 0, 0]}
              size={[0.09, 0.2, 0.075]}
              color="#fa704a"
              glow
            />
            <Block
              at={[0.08, 0.025, 0.055]}
              size={[0.047, 0.047, 0.025]}
              color="#203549"
            />
          </group>
        ))}
      </group>
    </>
  );
}

function Plant() {
  return (
    <group>
      <group position-y={0.06} scale={[1.6, 1, 1.6]}>
        <ModelBatch
          model={workshopTheme.plant}
          placements={[{ at: [0, 0, 0], size: 1.55, yaw: 0.4 }]}
        />
      </group>
      <mesh position-y={0.32} castShadow>
        <cylinderGeometry args={[0.38, 0.28, 0.64, 8]} />
        <meshStandardMaterial color="#c76745" />
      </mesh>
      <mesh position-y={0.63} castShadow>
        <cylinderGeometry args={[0.425, 0.425, 0.15, 8]} />
        <meshStandardMaterial color="#ffac7a" />
      </mesh>
    </group>
  );
}

interface ParticlesProps {
  item: "coffee" | "plant" | "aquarium";
  motion: OfficeMotion;
}

function Particles({ item, motion }: ParticlesProps) {
  const ref = useRef<Group>(null);
  const steam = item === "coffee";
  const water = item === "plant";
  useFrame(() => {
    const group = ref.current;
    if (!group) {
      return;
    }
    group.visible = item === "aquarium" || motion.restingAt(item);
    if (!group.visible) {
      return;
    }
    group.children.forEach((dot, i) => {
      const phase = (motion.clock * 0.85 + i / 3) % 1;
      const drift = Math.sin(phase * Math.PI * 2 + i) * 0.065;
      dot.position.set(
        drift,
        water ? -phase * 0.62 : phase * 0.65,
        water ? phase * 0.47 : 0,
      );
      dot.scale.setScalar(Math.sin(Math.PI * phase));
    });
  });
  const position: V = steam ? [-0.2, 1.1, 0.42] : [0.62, 1.03, 0.19];
  const color = steam ? "#fff1c8" : "#91eaff";

  return (
    <group ref={ref} position={water ? [0, 1.4, -0.75] : position}>
      {[0, 1, 2].map((n) => (
        <mesh key={n}>
          <icosahedronGeometry args={[steam ? 0.078 : 0.052, 0]} />
          <meshBasicMaterial transparent opacity={0.85} color={color} />
        </mesh>
      ))}
    </group>
  );
}

const models = {
  plant: Plant,
  lamp: Lamp,
  coffee: Coffee,
  aquarium: Aquarium,
  rug: Rug,
  sofa: Sofa,
};
interface DecorProps {
  items: readonly Decoration[];
  motion: OfficeMotion;
}

export function Furnishings({ items, motion }: DecorProps) {
  return items.map((item) => {
    const Model = models[item];
    const { x, z } = fixtures[item];

    return (
      <group key={item} position={[x, 0, z]}>
        <Model motion={motion} />
        {(item === "coffee" || item === "plant" || item === "aquarium") && (
          <Particles item={item} motion={motion} />
        )}
      </group>
    );
  });
}
