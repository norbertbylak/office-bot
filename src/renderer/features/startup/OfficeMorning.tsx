import "./morning.css";

// Small articulated illustration. Scene motion is independent of CLI readiness.
export function OfficeMorning() {
  return (
    <svg
      viewBox="0 0 360 172"
      aria-hidden="true"
      className="morning mx-auto w-[320px] max-w-full"
    >
      <defs>
        <linearGradient id="fur" x2="0.35" y2="1">
          <stop stopColor="white" />
          <stop offset="0.68" stopColor="var(--color-cream)" />
          <stop offset="1" stopColor="var(--color-accent)" />
        </linearGradient>
        <linearGradient id="screen" x1="0" x2="0.8" y2="1">
          <stop stopColor="var(--color-keel)" />
          <stop offset="1" stopColor="var(--color-laptop)" />
        </linearGradient>
        <path id="glint" d="M0 -9 Q1 -1 8 0 Q1 1 0 9 Q-1 1 -8 0 Q-1 -1 0 -9" />
      </defs>
      <ellipse
        cx="180"
        cy="151"
        rx="138"
        ry="12"
        fill="var(--color-shadow)"
        opacity=".55"
      />
      <g className="morning-sparks" fill="var(--color-honey)">
        <use href="#glint" x="83" y="65" />
        <use href="#glint" x="251" y="32" />
        <use href="#glint" x="281" y="77" />
        <circle cx="112" cy="34" r="2" />
        <circle cx="258" cy="86" r="2" />
      </g>
      <path
        d="M38 150 H322"
        stroke="var(--color-keel)"
        strokeWidth="2"
        strokeLinecap="round"
        opacity=".45"
      />
      <g className="morning-desk">
        <g fill="var(--color-leaf)">
          <path d="M83 125 Q52 118 53 99 Q74 96 83 125Z" />
          <path d="M81 125 Q61 76 81 79 Q96 84 81 125Z" opacity=".68" />
          <path d="M81 125 Q87 94 105 99 Q107 116 81 125Z" />
        </g>
        <path
          d="M63 122H99L95 145Q94 150 89 150H73Q68 150 67 145Z"
          fill="var(--color-pot)"
        />
        <rect
          x="61"
          y="119"
          width="40"
          height="7"
          rx="3"
          fill="var(--color-accent)"
        />
        <path
          d="M288 128 C309 122 304 145 288 143"
          stroke="var(--color-sunrise)"
          strokeWidth="5"
          fill="none"
        />
        <path
          d="M262 123H292V140Q292 150 282 150H272Q262 150 262 140Z"
          fill="var(--color-honey)"
        />
        <path
          className="morning-steam"
          d="M274 115 C281 107 267 107 274 98 M282 115 Q287 111 282 106"
          stroke="var(--color-cream)"
          strokeWidth="2.5"
          strokeLinecap="round"
          fill="none"
        />
      </g>
      <g className="morning-bot" fill="url(#fur)">
        <g className="morning-ear">
          <path d="M181 66 C181 -11 234 -5 212 43 L201 70 Z" />
          <path
            d="M192 56 Q198 17 206 24 Q212 29 199 56"
            fill="var(--color-coral)"
          />
        </g>
        <path d="M164 65 C156 9 119 23 114 55 Q112 73 127 66 L143 51 L147 71 Z" />
        <rect x="119" y="49" width="122" height="89" rx="36" />
        <rect
          x="131"
          y="64"
          width="98"
          height="58"
          rx="25"
          fill="var(--color-visor)"
        />
        <g className="morning-eyes" fill="var(--color-mint)">
          <rect x="154" y="80" width="9" height="19" rx="4.5" />
          <rect x="197" y="80" width="9" height="19" rx="4.5" />
        </g>
        <path
          d="M144 99l-2 4m8-4-2 4m65-4-2 4m8-4-2 4"
          stroke="var(--color-coral)"
          strokeLinecap="round"
          strokeWidth="3"
        />
      </g>
      <g className="morning-desk">
        <path
          d="M132 147 L125 112 Q124 105 132 105 H228 Q236 105 235 112 L228 147Z"
          fill="url(#screen)"
          stroke="var(--color-keel)"
          strokeWidth="2"
        />
        <rect
          x="117"
          y="144"
          width="126"
          height="6"
          rx="3"
          fill="var(--color-keel)"
        />
        <path
          d="M171 120l6 5-6 5"
          stroke="var(--color-cream)"
          strokeWidth="3"
          strokeLinecap="round"
          fill="none"
        />
        <path
          className="morning-cursor"
          d="M182 130h8"
          stroke="var(--color-honey)"
          strokeWidth="3"
          strokeLinecap="round"
        />
      </g>
    </svg>
  );
}
