import { useMemo } from "react";
import type { Decoration } from "#shared/office/progress";
import type { Office } from "#shared/office/team";
import { DeskLights } from "./DeskLights";
import { Furnishings } from "./Furnishings";
import { useLabels } from "./useLabels";
import { workshop } from "../../layout/workshop";
import { workshopTheme } from "../../layout/workshopTheme";
import type { PetInteraction } from "../../petInteraction";
import { usePetPicking } from "../interaction/usePetPicking";
import { PetBatch } from "../pets/PetBatch";
import { ModelBatch } from "./ModelBatch";
import { useRoomMotion } from "./useRoomMotion";

interface RoomProps {
  extraFloor: boolean;
  interaction: PetInteraction;
  placed: readonly Decoration[];
  preview: Decoration | undefined;
  office: Office;
  visible: boolean;
}

export function Room({
  extraFloor,
  office,
  placed,
  preview,
  visible,
  interaction,
}: RoomProps) {
  const room = usePetPicking(interaction);
  const batches = useMemo(
    () => workshop(office, workshopTheme, extraFloor),
    [office, extraFloor],
  );
  const simulation = useRoomMotion(
    batches,
    visible && office.assignments.length > 0,
    interaction,
    placed,
  );
  useLabels(simulation, interaction.labels);
  const displayed =
    preview && !placed.includes(preview) ? [...placed, preview] : placed;

  return (
    <group ref={room} position={[0, -0.5, 0]}>
      <Furnishings items={displayed} motion={simulation} />
      <DeskLights signals={interaction.signals} motion={simulation} />
      {Array.from(batches, ([model, placements]) =>
        placements[0]?.walk ? (
          <PetBatch
            key={model}
            model={model}
            placements={placements}
            motion={simulation}
          />
        ) : (
          <ModelBatch key={model} model={model} placements={placements} />
        ),
      )}
    </group>
  );
}
