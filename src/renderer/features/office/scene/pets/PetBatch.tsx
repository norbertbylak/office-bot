import { useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import { InstancedMesh, Matrix4, Vector3, Sphere } from "three";
import { useOfficeModel } from "../useOfficeModel";
import type { Placement } from "../../layout/workshop";
import type { OfficeMotion } from "../../motion/officeMotion";
import { preparePetRig } from "./petRig";

interface PetBatchProps {
  model: string;
  placements: Placement[];
  motion: OfficeMotion;
}

export function PetBatch({ model, placements, motion }: PetBatchProps) {
  const gltf = useOfficeModel("pets", model);
  const rig = useMemo(() => preparePetRig(gltf), [gltf]);
  const pets = useMemo(
    () =>
      placements.map((home) => ({
        home,
        actor: motion.actors.get(home.walk!.agentId)!,
        scale: new Vector3().setScalar(
          (typeof home.size === "number" ? home.size : home.size[1]) /
            rig.height,
        ),
      })),
    [placements, rig, motion],
  );
  const userData = useMemo(
    () => ({ agentIds: pets.map(({ home }) => home.walk!.agentId) }),
    [pets],
  );
  // One stable broad-phase sphere encloses every route for this species.
  const bounds = useMemo(() => {
    const sphere = new Sphere();
    const point = new Vector3();
    for (const { home } of motion.actors.values()) {
      const { dx, dz } = home.walk!;
      sphere.expandByPoint(point.set(...home.at));
      sphere.expandByPoint(
        point.set(home.at[0] + dx, home.at[1], home.at[2] + dz),
      );
    }
    sphere.radius += 2;

    return sphere;
  }, [motion]);
  const batches = useRef<(InstancedMesh | null)[]>([]);
  const scratch = useMemo(
    () => ({
      world: new Matrix4(),
      pose: new Matrix4(),
      lean: new Matrix4(),
      tilt: new Matrix4(),
      breath: new Matrix4(),
    }),
    [],
  );

  useFrame(() => {
    const { world, pose, lean, breath, tilt } = scratch;
    for (const [index, pet] of pets.entries()) {
      const { home, actor, scale } = pet;
      const { x, z, yaw, breath: inhale, gaitTime, blink } = actor.pose;
      world
        .makeRotationY(yaw + actor.look * 0.24)
        .scale(scale)
        .setPosition(x, home.at[1] + actor.pose.lift, z)
        .multiply(rig.origin);
      lean.makeRotationZ(actor.look * 0.024);
      if (actor.pose.pitch) {
        const { x, y, z } = rig.center;
        lean
          .multiply(tilt.makeTranslation(x, y, z))
          .multiply(tilt.makeRotationX(actor.pose.pitch))
          .multiply(tilt.makeTranslation(-x, -y, -z));
      }
      breath.makeScale(1, 1 + inhale * 0.025, 1);
      const gaitFrame =
        gaitTime !== null && rig.gait.length
          ? rig.gait[
              Math.floor(
                ((gaitTime % rig.stride) / rig.stride) * rig.gait.length,
              )
            ]
          : undefined;
      const frame = gaitFrame ?? rig.rest;
      for (const [partIndex, part] of rig.parts.entries()) {
        const batch = batches.current[partIndex];
        if (!batch) {
          continue;
        }
        pose.copy(world);
        if (!part.name.startsWith("leg-")) {
          pose.multiply(lean).multiply(breath);
        }
        if (actor.pose.typing && part.name.startsWith("leg-front")) {
          const side = part.name.endsWith("left") ? 1 : -1;
          const tap = (1 + side * actor.pose.typing) * 0.045 * rig.height;
          pose.multiply(tilt.makeTranslation(0, tap, tap * 0.6));
        }
        batch.setMatrixAt(index, pose.multiply(frame[partIndex]!));
        const weights = part.morphTargetInfluences;
        const targets = part.morphTargetDictionary;
        if (
          weights &&
          targets &&
          "blink" in targets &&
          "lookRight" in targets &&
          "lookLeft" in targets
        ) {
          weights[targets.blink] = blink;
          weights[targets.lookRight] = Math.max(0, actor.eyes);
          weights[targets.lookLeft] = Math.max(0, -actor.eyes);
          batch.setMorphAt(index, part);
        }
      }
    }
    for (const batch of batches.current) {
      if (batch) {
        batch.instanceMatrix.needsUpdate = true;
        if (batch.morphTexture) {
          batch.morphTexture.needsUpdate = true;
        }
      }
    }
  });

  return rig.parts.map((part, index) => (
    <instancedMesh
      key={part.uuid}
      ref={(batch) => {
        batches.current[index] = batch;
      }}
      args={[part.geometry, part.material, pets.length]}
      boundingSphere={bounds}
      userData={userData}
      frustumCulled={false}
      castShadow
      receiveShadow
    />
  ));
}
