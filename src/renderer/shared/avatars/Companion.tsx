import { useId } from "react";
import { avatarModels } from "#shared/office/avatars";
import type { SpecialistId } from "#shared/office/specialists";

export const specialistTone: Record<SpecialistId, string> = {
  designer: "[--color-tint:var(--color-lilac)]",
  feedback: "[--color-tint:var(--color-rose)]",
  coordinator: "[--color-tint:var(--color-honey)]",
  developer: "[--color-tint:var(--color-coral)]",
  qa: "[--color-tint:var(--color-mint)]",
  researcher: "[--color-tint:var(--color-review-blue)]",
  writer: "[--color-tint:var(--color-rose)]",
  data: "[--color-tint:var(--color-mint)]",
  support: "[--color-tint:var(--color-lilac)]",
  release: "[--color-tint:var(--color-honey)]",
};

const ears = {
  cat: "M20 74Q9 12 23 16Q38 18 68 47L56 80Z",
  bunny: "M35 64C-10 -2 41 -24 53 45L55 61Z",
  tiger: "M14 65C-10 15 41 10 54 46L43 64Z",
  pig: "M26 70L4 43Q0 37 10 33Q34 24 52 49Z",
  dog: "M36 42C-4 30 -9 114 14 104Q41 96 45 49Z",
};

interface CompanionProps {
  avatarIndex: number;
  className?: string;
}

// The same illustrated face appears at both roster and studio scale.
export function Companion({ avatarIndex, className }: CompanionProps) {
  const id = useId();
  const animal = avatarModels[avatarIndex % avatarModels.length]!;
  const shell = `url(#${id}-shell)`;
  const glass = `url(#${id}-glass)`;

  return (
    <svg
      width={170}
      height={150}
      viewBox="0 0 170 150"
      aria-hidden="true"
      className={className}
      color="var(--color-tint)"
    >
      <defs>
        <radialGradient id={id + "-shell"} cx=".37" cy=".2" r=".82">
          <stop stopColor="white" />
          <stop offset=".64" stopColor="currentColor" />
          <stop
            offset=".88"
            stopColor="color-mix(in srgb, currentColor 77%, var(--color-visor))"
          />
          <stop offset="1" stopColor="currentColor" />
        </radialGradient>
        <linearGradient id={id + "-glass"} x2=".28" y2="1">
          <stop stopColor="var(--color-keel)" />
          <stop offset=".42" stopColor="var(--color-visor)" />
          <stop offset="1" stopColor="var(--color-shadow)" />
        </linearGradient>
        <g id={id + "-ear"}>
          <path d={ears[animal]} fill={shell} />
          <path
            d={ears[animal]}
            fill="var(--color-visor)"
            opacity=".51"
            transform="translate(11 22) scale(.63)"
          />
        </g>
      </defs>
      <use href={"#" + id + "-ear"} />
      <use href={"#" + id + "-ear"} transform="translate(170 0) scale(-1 1)" />
      <rect x="10" y="37" width="150" height="107" rx="46" fill={shell} />
      {animal === "tiger" && (
        <path
          d="M56 37l10 17 2-17h11l6 21 6-21h11l2 17 10-17"
          fill="var(--color-visor)"
        />
      )}
      <rect
        x="22"
        y="56"
        width="124"
        height="75"
        rx="33"
        fill="var(--color-ink)"
        opacity=".5"
      />
      <rect x="22" y="54" width="124" height="74" rx="33" fill={glass} />
      <path d="M31 83Q37 58 59 59H105Q43 68 31 83" fill="white" opacity=".22" />
      <g className="companion-eyes" fill="var(--color-mint)">
        <rect x="51" y="79" width="12" height="24" rx="6" />
        <rect x="101" y="79" width="12" height="24" rx="6" />
      </g>
      {animal === "pig" ? (
        <g fill="var(--color-visor)">
          <rect
            x="69"
            y="101"
            width="27"
            height="14"
            rx="7"
            fill="var(--color-rose)"
          />
          <circle cx="78" cy="108" r="2" />
          <circle cx="87" cy="108" r="2" />
        </g>
      ) : (
        <path
          d="M75 103Q82 111 89 103"
          stroke="var(--color-mint)"
          strokeWidth="3"
          strokeLinecap="round"
          fill="none"
        />
      )}
      <path
        d="M44 106l-3 5m10-5-3 5m68-5-3 5m10-5-3 5"
        stroke="var(--color-rose)"
        strokeWidth="3.5"
        strokeLinecap="round"
      />
      <path
        d="M35 47Q47 39 64 41"
        stroke="white"
        strokeWidth="4"
        strokeLinecap="round"
        opacity=".65"
      />
    </svg>
  );
}
