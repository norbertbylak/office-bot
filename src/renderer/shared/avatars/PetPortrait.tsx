import { avatarModels } from "#shared/office/avatars";

interface PortraitProps {
  index: number;
  className?: string;
}

export function PetPortrait({ index, className }: PortraitProps) {
  const model = avatarModels[index % avatarModels.length];

  return (
    <img
      alt=""
      draggable={false}
      src={`./models/pets/portraits/${model}.png`}
      className={className}
    />
  );
}
