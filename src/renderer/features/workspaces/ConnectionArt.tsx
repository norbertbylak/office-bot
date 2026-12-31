import type { ReactNode } from "react";

interface IntroductionProps {
  title: string;
  phone?: boolean;
  children: ReactNode;
}

export function Introduction({ title, phone, children }: IntroductionProps) {
  return (
    <div className="relative isolate flex min-h-44 items-center overflow-hidden rounded-2xl border border-white/5 bg-stage px-6 py-5">
      <div className="w-[55%]">
        <h3 className="mb-1.5 text-xl leading-tight font-semibold tracking-tight wrap-anywhere">
          {title}
        </h3>
        <div className="text-[13px] leading-5 text-ink/70">{children}</div>
      </div>
      <svg
        viewBox="0 0 256 176"
        className="absolute right-2 -z-10 w-[43%] overflow-visible"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="frame" x2="0.35" y2="1">
            <stop stopColor="var(--color-cream)" />
            <stop offset=".46" stopColor="var(--color-muted)" />
            <stop offset="1" stopColor="var(--color-keel)" />
          </linearGradient>
          {["sunrise", "lilac"].map((tone) => (
            <radialGradient key={tone} id={`halo-${tone}`}>
              <stop stopColor={`var(--color-${tone})`} stopOpacity=".22" />
              <stop
                offset="1"
                stopColor={`var(--color-${tone})`}
                stopOpacity="0"
              />
            </radialGradient>
          ))}
          <pattern
            id="grid-points"
            width="14"
            height="14"
            patternUnits="userSpaceOnUse"
          >
            <circle
              cx="7"
              cy="7"
              r=".9"
              fill="var(--color-cream)"
              opacity=".16"
            />
          </pattern>
          <path
            id="spark"
            d="M0 -9 Q1 -1 8 0 Q1 1 0 9 Q-1 1 -8 0 Q-1 -1 0 -9"
          />
        </defs>
        <circle cx="88" cy="105" r="141" fill="url(#halo-sunrise)" />
        <circle cx="202" cy="86" r="126" fill="url(#halo-lilac)" />
        <rect
          x="-6"
          y="-30"
          width="281"
          height="254"
          fill="url(#grid-points)"
        />
        <ellipse cx="136" cy="142" rx="103" ry="9" className="fill-shadow/60" />
        <g transform="rotate(-6 93 98)">
          <rect
            x="34"
            y="52"
            width="119"
            height="83"
            rx="11"
            fill="url(#frame)"
          />
          <rect
            x="37"
            y="55"
            width="113"
            height="78"
            rx="9"
            className="fill-shadow"
          />
          <rect
            x="42"
            y="60"
            width="103"
            height="68"
            rx="5"
            className="fill-visor"
          />
          <circle
            cx="94"
            cy="95"
            r="52"
            fill="url(#halo)"
            className="text-accent"
          />
          <image
            href="./models/pets/portraits/bunny.png"
            x="62"
            y="62"
            width="63"
            height="63"
          />
          <path fill="url(#frame)" d="M21 132h145q0 10-12 10H33q-12 0-12-10" />
          <path className="fill-keel" d="M76 132h35q0 4-5 4H81q-5 0-5-4" />
        </g>
        <g transform="rotate(8 187 101)">
          {phone ? (
            <>
              <rect
                x="157"
                y="45"
                width="59"
                height="105"
                rx="14"
                fill="url(#frame)"
              />
              <rect
                x="160"
                y="48"
                width="53"
                height="99"
                rx="12"
                className="fill-shadow"
              />
              <rect
                x="163"
                y="51"
                width="47"
                height="93"
                rx="10"
                className="fill-laptop"
              />
              <rect
                x="178"
                y="54"
                width="17"
                height="5"
                rx="3"
                className="fill-shadow"
              />
              <image
                href="./models/pets/portraits/cat.png"
                x="166"
                y="68"
                width="41"
                height="41"
              />
              <rect
                x="171"
                y="117"
                width="31"
                height="6"
                rx="3"
                className="fill-mint"
              />
              <path d="M179 140h15" stroke="white" strokeLinecap="round" />
            </>
          ) : (
            [66, 94, 122].map((y) => (
              <g key={y} transform={`translate(147 ${y})`}>
                <rect width="79" height="27" rx="7" className="fill-shadow" />
                <rect width="79" height="23" rx="7" fill="url(#frame)" />
                <rect
                  x="3"
                  y="3"
                  width="73"
                  height="17"
                  rx="5"
                  className="fill-laptop"
                />
                <path
                  d="M11 9v5m5-5v5m5-5v5m5-5v5"
                  stroke="var(--color-muted)"
                  strokeWidth="2"
                  strokeLinecap="round"
                />
                <circle cx="65" cy="11.5" r="3" className="fill-mint" />
              </g>
            ))
          )}
        </g>
        <g className="fill-honey">
          <use href="#spark" x="27" y="46" />
          <use href="#spark" x="233" y="119" />
          <circle cx="46" cy="32" r="2" />
        </g>
        <g transform="translate(113 16) rotate(6 21 15)">
          <path
            className="fill-accent"
            d="M10 0h24a10 10 0 0 1 10 10v10a10 10 0 0 1-10 10H18L9 37v-7A10 10 0 0 1 0 20V10A10 10 0 0 1 10 0"
          />
          {[13, 22, 31].map((x) => (
            <circle key={x} cx={x} cy="15" r="2.4" className="fill-visor" />
          ))}
        </g>
      </svg>
    </div>
  );
}
