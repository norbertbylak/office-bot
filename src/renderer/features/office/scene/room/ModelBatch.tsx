import { useCallback, useMemo } from "react";
import {
  Box3,
  InstancedMesh,
  Matrix4,
  Mesh,
  type Object3D,
  Vector3,
} from "three";
import { useOfficeModel } from "../useOfficeModel";
import type { Placement } from "../../layout/workshop";

interface ModelBatchProps {
  model: string;
  placements: Placement[];
}

function isMesh(node: Object3D): node is Mesh {
  return node instanceof Mesh;
}

interface PartProps {
  mesh: Mesh;
  matrices: Matrix4[];
}

function ModelPart({ mesh, matrices }: PartProps) {
  const positionInstances = useCallback(
    (batch: InstancedMesh | null) => {
      if (!batch) {
        return;
      }
      const world = new Matrix4();
      matrices.forEach((matrix, index) => {
        batch.setMatrixAt(
          index,
          world.multiplyMatrices(matrix, mesh.matrixWorld),
        );
      });
      batch.instanceMatrix.needsUpdate = true;
      batch.computeBoundingSphere();
    },
    [matrices, mesh],
  );

  return (
    <instancedMesh
      ref={positionInstances}
      args={[mesh.geometry, mesh.material, matrices.length]}
      castShadow
      receiveShadow
    />
  );
}

export function ModelBatch({ model, placements }: ModelBatchProps) {
  const { scene } = useOfficeModel("room", model);
  const { parts, origin, extent } = useMemo(() => {
    scene.updateMatrixWorld(true);
    const box = new Box3().setFromObject(scene);
    const center = box.getCenter(new Vector3());
    const parts: Mesh[] = [];
    scene.traverse((node) => {
      if (isMesh(node)) {
        parts.push(node);
      }
    });

    return {
      parts,
      origin: new Matrix4().makeTranslation(-center.x, -box.min.y, -center.z),
      extent: box.getSize(new Vector3()),
    };
  }, [scene]);
  const matrices = useMemo(
    () =>
      placements.map(({ at, size, yaw }) => {
        const scale =
          typeof size === "number"
            ? new Vector3().setScalar(size / extent.y)
            : new Vector3(...size).divide(extent);

        return new Matrix4()
          .makeRotationY(yaw)
          .scale(scale)
          .setPosition(...at)
          .multiply(origin);
      }),
    [placements, extent, origin],
  );

  return parts.map((mesh) => (
    <ModelPart key={mesh.uuid} mesh={mesh} matrices={matrices} />
  ));
}
