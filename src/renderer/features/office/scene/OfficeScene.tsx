import { Suspense } from "react";
import { useTranslation } from "react-i18next";
import { Canvas, useThree } from "@react-three/fiber";
import { Vector3, type OrthographicCamera } from "three";
import type { Decoration } from "#shared/office/progress";
import type { Office } from "#shared/office/team";
import { firstDesk } from "../layout/workshop";
import { fixtures } from "../layout/furnishings";
import { officeZoom, type ScreenPoint } from "../camera";
import type { PetInteraction } from "../petInteraction";
import { Room } from "./room/Room";

interface OfficeSceneProps {
  pan: ScreenPoint;
  zoom: number;
  preview: Decoration | undefined;
}

function OfficeCamera({
  pan,
  zoom,
  preview,
  compact,
}: OfficeSceneProps & { compact: boolean }) {
  const { camera, size } = useThree();
  const { width, height } = size;
  const scale = preview
    ? Math.min(116, width / 4, height / 5)
    : (officeZoom.pixelsPerUnit * zoom) / 100;
  const home = compact ? firstDesk : undefined;
  const target = preview ? fixtures[preview] : home;
  const offset = target
    ? new Vector3(target.x, preview ? 0.2 : 0, target.z).applyQuaternion(
        camera.quaternion.clone().invert(),
      )
    : null;

  return (
    <primitive
      object={camera}
      zoom={scale}
      view={{
        enabled: true,
        fullWidth: width,
        fullHeight: height,
        width,
        height,
        offsetX: (offset?.x ?? 0) * scale + (preview ? 0 : -pan.x),
        offsetY: -(offset?.y ?? 0) * scale + (preview ? height * 0.1 : -pan.y),
      }}
      onUpdate={(updated: OrthographicCamera) =>
        updated.updateProjectionMatrix()
      }
    />
  );
}

export function OfficeScene({
  pan,
  zoom,
  office,
  placed,
  preview,
  visible,
  interaction,
}: OfficeSceneProps & {
  placed: readonly Decoration[];
  office: Office;
  visible: boolean;
  interaction: PetInteraction;
}) {
  const { t } = useTranslation();
  const extraFloor =
    placed.some((item) => fixtures[item].x >= 0) ||
    (preview !== undefined && fixtures[preview].x >= 0);
  const compact =
    !extraFloor && office.assignments.every((seat) => seat.bay === 0);

  return (
    <div
      className="h-full w-full"
      role="img"
      aria-label={t("office.scene", { count: office.assignments.length })}
    >
      <Canvas
        orthographic
        shadows
        camera={{ position: [80, 79, 100], near: 0.1, far: 500 }}
        dpr={[1, 1.5]}
        frameloop="demand"
        fallback={<span>{t("office.unavailable")}</span>}
      >
        <OfficeCamera
          compact={compact}
          preview={preview}
          pan={pan}
          zoom={zoom}
        />
        <hemisphereLight args={["#d2e3ff", "#86847c", 1.35]} />
        <directionalLight
          castShadow
          position={[2, 10, 5]}
          intensity={1.75}
          color="#ffdbab"
          shadow-mapSize={[1024, 1024]}
          shadow-camera-left={-7}
          shadow-camera-right={7}
          shadow-camera-top={7}
          shadow-camera-bottom={-7}
          shadow-normalBias={0.025}
        />
        <directionalLight
          position={[-3, 5, -4]}
          intensity={1.35}
          color="#a8cbf0"
        />
        <Suspense fallback={null}>
          <Room
            extraFloor={extraFloor}
            preview={preview}
            placed={placed}
            office={office}
            visible={visible}
            interaction={interaction}
          />
        </Suspense>
        <gridHelper
          args={[80, 90, "#39464c", "#2d383d"]}
          position={[0, -1.25, 0]}
        />
        <mesh
          rotation={[-Math.PI / 2, 0, 0]}
          position={[0, -1.23, 0]}
          receiveShadow
        >
          <planeGeometry args={[50, 50]} />
          <shadowMaterial transparent opacity={0.44} />
        </mesh>
      </Canvas>
    </div>
  );
}
