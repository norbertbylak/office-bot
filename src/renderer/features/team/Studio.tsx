import {
  Braces,
  ChartColumn,
  ClipboardCheck,
  FilePenLine,
  Headphones,
  ListChecks,
  MessagesSquare,
  Newspaper,
  PenTool,
  Telescope,
} from "lucide-react";
import type { SpecialistId } from "#shared/office/specialists";
import { Companion } from "../../shared/avatars/Companion";
import "./studio.css";

const badges = {
  designer: PenTool,
  feedback: MessagesSquare,
  coordinator: ListChecks,
  developer: Braces,
  qa: ClipboardCheck,
  researcher: Telescope,
  writer: FilePenLine,
  data: ChartColumn,
  support: Headphones,
  release: Newspaper,
};

interface StudioProps {
  specialist: SpecialistId;
  avatarIndex: number;
}

export function Studio({ specialist, avatarIndex }: StudioProps) {
  const Badge = badges[specialist];
  const drawing = specialist === "designer";

  return (
    <svg
      viewBox="0 0 360 270"
      aria-hidden="true"
      className="pointer-events-none absolute right-[1%] bottom-0 h-full w-[52%] text-tint"
      preserveAspectRatio="xMidYMax meet"
    >
      <defs>
        <linearGradient id="studio-case" x2=".2" y2="1">
          <stop stopColor="white" />
          <stop offset=".64" stopColor="currentColor" />
          <stop offset="1" stopColor="var(--color-keel)" />
        </linearGradient>
        <linearGradient id="studio-pad" x2="0" y2="1">
          <stop stopColor="var(--color-keel)" />
          <stop offset="1" stopColor="var(--color-visor)" />
        </linearGradient>
        <path
          id="studio-star"
          d="M0 -9Q1 -1 8 0Q1 1 0 9Q-1 1 -8 0Q-1 -1 0 -9"
        />
      </defs>
      <g fill="none" stroke="currentColor" strokeOpacity=".22">
        <circle cx="185" cy="146" r="118" strokeDasharray="2 6" />
        <ellipse
          cx="187"
          cy="150"
          rx="178"
          ry="68"
          transform="rotate(-25 187 150)"
        />
      </g>
      <g fill="var(--color-honey)">
        <use href="#studio-star" x="96" y="46" />
        <use href="#studio-star" x="305" y="142" />
        <use href="#studio-star" x="68" y="157" />
        <circle cx="59" cy="63" r="2" />
        <circle cx="252" cy="29" r="2.5" />
      </g>
      <g fill="currentColor">
        <use href="#studio-star" x="203" y="32" />
        <use href="#studio-star" x="24" y="174" />
        <circle cx="293" cy="181" r="3" />
        <circle cx="139" cy="28" r="3" />
      </g>
      <ellipse
        cx="185"
        cy="236"
        rx="137"
        ry="16"
        fill="var(--color-shadow)"
        opacity=".42"
      />
      <g className="studio-float">
        <g transform="translate(22 91) rotate(-13)">
          <rect y="4" width="72" height="51" rx="10" fill="currentColor" />
          <rect width="72" height="51" rx="10" fill="var(--color-cream)" />
          <circle cx="13" cy="9" r="2" fill="var(--color-coral)" />
          <path
            d="M21 9H34"
            stroke="var(--color-pot)"
            strokeWidth="3"
            strokeLinecap="round"
          />
          {drawing ? (
            <>
              <rect
                x="7"
                y="16"
                width="58"
                height="28"
                rx="5"
                fill="currentColor"
              />
              <circle cx="47" cy="24" r="5" fill="var(--color-cream)" />
              <path
                d="M8 41L23 24L38 38L47 32L64 42Q63 44 59 44H12Q9 44 8 41"
                fill="var(--color-visor)"
                opacity=".78"
              />
            </>
          ) : (
            <path
              d="M11 21H61M11 30H43M11 39H53"
              stroke="var(--color-visor)"
              strokeWidth="4"
              strokeLinecap="round"
            />
          )}{" "}
        </g>
        <g transform="translate(280 51) rotate(13)">
          <rect
            y="4"
            width="56"
            height="56"
            rx="16"
            fill="var(--color-visor)"
          />
          <rect width="56" height="56" rx="16" fill="url(#studio-case)" />
          <Badge x="13" y="13" size={30} color="var(--color-visor)" />
        </g>
      </g>
      <rect
        x="125"
        y="160"
        width="118"
        height="70"
        rx="34"
        fill="url(#studio-case)"
      />
      <g transform="translate(89 31) rotate(-6 93 126) scale(1.08)">
        <Companion avatarIndex={avatarIndex} />
      </g>
      {drawing ? (
        <Sketchpad />
      ) : (
        <g>
          <path
            d="M117 231L106 177Q105 171 113 171H248Q257 171 255 180L244 231Z"
            fill="url(#studio-pad)"
            stroke="currentColor"
            strokeWidth="2"
          />
          <rect
            x="99"
            y="231"
            width="165"
            height="9"
            rx="4"
            fill="url(#studio-case)"
          />
          <Badge x="167" y="187" size={28} color="currentColor" />
          <path
            d="M69 213Q44 206 57 225Q60 229 70 228"
            stroke="var(--color-honey)"
            strokeWidth="5"
            fill="none"
          />
          <path
            d="M64 205H95V226Q95 238 80 238Q64 238 64 226Z"
            fill="var(--color-honey)"
          />
          <path
            d="M73 198Q79 191 73 188T77 177M83 198Q89 191 83 188"
            fill="none"
            stroke="var(--color-cream)"
            strokeLinecap="round"
            strokeWidth="2"
          />
        </g>
      )}
    </svg>
  );
}

function Sketchpad() {
  return (
    <>
      <g strokeLinejoin="round">
        <path
          d="M107 202H239L260 233V239H73V233Z"
          fill="var(--color-keel)"
          stroke="var(--color-keel)"
          strokeWidth="9"
        />
        <path
          d="M107 200H238L260 232H73Z"
          fill="url(#studio-pad)"
          stroke="currentColor"
          strokeWidth="4"
        />
        <path
          d="M111 221Q130 204 151 216T213 210"
          fill="none"
          stroke="var(--color-mint)"
          strokeWidth="2"
          strokeLinecap="round"
        />
        <circle cx="150" cy="216" r="3" fill="var(--color-mint)" />
      </g>
      <g transform="rotate(-28 110 190)">
        <rect
          x="104"
          y="129"
          width="13"
          height="81"
          rx="6"
          fill="var(--color-honey)"
        />
        <rect
          x="104"
          y="127"
          width="13"
          height="14"
          rx="4"
          fill="var(--color-coral)"
        />
        <path d="M104 206H117L110 222Z" fill="var(--color-cream)" />
        <path d="M108 217H112L110 222Z" fill="var(--color-shadow)" />
      </g>
      <g fill="url(#studio-case)">
        <rect
          x="93"
          y="171"
          width="41"
          height="34"
          rx="17"
          transform="rotate(-24 110 190)"
        />
        <rect
          x="213"
          y="186"
          width="43"
          height="32"
          rx="16"
          transform="rotate(12 230 207)"
        />
      </g>
      <g transform="translate(265 216)">
        {["mint", "coral", "honey", "lilac"].map((tone, index) => (
          <rect
            key={tone}
            x="-5"
            y="-6"
            width="53"
            height="19"
            rx="4"
            fill={`var(--color-${tone})`}
            transform={`rotate(${index * 18 - 42})`}
          />
        ))}
        <circle cy="3" r="3" fill="var(--color-visor)" />
      </g>
    </>
  );
}
