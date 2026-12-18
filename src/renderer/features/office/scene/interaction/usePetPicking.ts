import { useFrame, useThree } from "@react-three/fiber";
import { useImperativeHandle, useMemo, useRef } from "react";
import { Group, InstancedMesh, Raycaster, Vector2 } from "three";
import type { ScreenPoint } from "../../camera";
import type { PetInteraction } from "../../petInteraction";

/** Use the rendered triangles and nearest surface, including furniture that occludes a pet. */
export function usePetPicking({ picker, refreshHover }: PetInteraction) {
  const room = useRef<Group>(null);
  const { camera, gl } = useThree();
  const ray = useMemo(() => new Raycaster(), []);
  const ndc = useMemo(() => new Vector2(), []);
  useImperativeHandle(
    picker,
    () => (point: ScreenPoint) => {
      if (!room.current) return;
      const rect = gl.domElement.getBoundingClientRect();
      ndc.set(
        ((point.x - rect.left) / rect.width) * 2 - 1,
        1 - ((point.y - rect.top) / rect.height) * 2,
      );
      ray.setFromCamera(ndc, camera);
      const hit = ray.intersectObject(room.current)[0];
      if (
        !(hit?.object instanceof InstancedMesh) ||
        hit.instanceId === undefined
      )
        return;
      const ids: unknown = hit.object.userData.agentIds;
      if (Array.isArray(ids)) {
        const id: unknown = ids[hit.instanceId];
        if (typeof id === "string") {
          // An orthographic viewer has the same direction from every point in the office.
          const { x, y, z } = ray.ray.direction;
          return { id, yaw: Math.atan2(-x, -z), pitch: Math.asin(y) };
        }
      }
      return undefined;
    },
    [camera, gl, ndc, ray],
  );
  const elapsed = useRef(0);
  useFrame((_, delta) => {
    elapsed.current += delta;
    if (elapsed.current >= 0.1) {
      elapsed.current = 0;
      refreshHover();
    }
  });
  return room;
}
