import type { Decoration } from "#shared/office/progress";

// Small illustrations keep the catalogue independent of the WebGL scene.
const art = {
  plant: (
    <>
      <path
        d="M37 45V14m0 22L20 21m17 16 15-15"
        stroke="#709766"
        strokeWidth="4"
      />
      <path d="M37 22Q20 9 37 2q15 9 0 20" fill="#abe08b" />
      <path d="M32 30Q8 31 10 12q20-1 22 18" fill="#70c49a" />
      <path d="M41 32Q39 9 64 12q0 21-23 20" fill="#92d37d" />
      <path d="M22 39h30l-4 17q-11 5-22 0Z" fill="#d27a51" />
      <rect x="19" y="35" rx="3" width="36" height="9" fill="#ffb57d" />
      <path d="M33 48q2-4 4 0 3-4 5 0l-5 5" fill="#ffdaa3" />
    </>
  ),
  rug: (
    <>
      <ellipse cx="37" cy="36" rx="34" ry="17" fill="#ae553b" />
      <ellipse cx="37" cy="33" rx="34" ry="17" fill="#f0996c" />
      <ellipse
        cx="37"
        cy="33"
        rx="29"
        ry="13"
        fill="none"
        stroke="#ffe0a2"
        strokeWidth="2"
      />
      <path
        d="m18 33 5-3 5 3-5 3zm13 0 6-5 6 5-6 5zm15 0 5-3 5 3-5 3z"
        fill="#ffe1ae"
      />
    </>
  ),
  lamp: (
    <>
      <ellipse cx="37" cy="54" rx="14" ry="5" fill="#b77054" />
      <path d="M37 53V9" stroke="#e8aa64" strokeWidth="5" />
      <path d="M16 33 24 11Q37 6 50 11l8 22Z" fill="#ffbd62" />
      <path d="m27 33 4-23h9l5 23" fill="#ffdb83" />
      <ellipse cx="37" cy="33" rx="21" ry="5" fill="#fff3ba" />
      <path d="M56 34v9" stroke="#ffe5ae" strokeWidth="2" />
      <circle cx="56" cy="45" r="2" fill="#eea354" />
    </>
  ),
  coffee: (
    <>
      <rect x="14" y="8" width="46" height="48" rx="6" fill="#b85243" />
      <rect x="12" y="8" width="46" height="45" rx="5" fill="#ef8867" />
      <path d="M18 23h34v26H18z" fill="#613936" />
      <path d="M31 25h8v6h-8z" fill="#ffae7a" />
      <path d="M37 37h7q5 6-6 7" fill="none" stroke="#ffe8be" strokeWidth="3" />
      <path d="M25 35h15q1 23-15 11Z" fill="#fff2db" />
      <circle cx="21" cy="16" r="3" fill="#ffdda7" />
      <path d="M38 16h12" stroke="#baf4c8" strokeWidth="4" />
    </>
  ),
  sofa: (
    <>
      <rect x="8" y="13" width="58" height="34" rx="7" fill="#4a8d88" />
      <path d="m15 19 14 2-3 15-13-3" fill="#ffc169" />
      <path d="m43 22 14-4 4 14-15 3" fill="#ffdebc" />
      <path d="M12 46h6v9h-6zm44 0h6v9h-6z" fill="#ac704f" />
      <rect x="5" y="33" width="64" height="17" rx="5" fill="#509e95" />
      <rect x="12" y="31" width="50" height="10" rx="4" fill="#a0e2bf" />
      {[3, 59].map((x) => (
        <rect
          key={x}
          x={x}
          y="25"
          width="12"
          height="21"
          rx="4"
          fill="#77c2aa"
        />
      ))}
    </>
  ),
  aquarium: (
    <>
      <rect x="6" y="10" width="62" height="43" rx="6" fill="#25628a" />
      <path d="M9 18h56v28H9z" fill="#4baac7" />
      <path d="M9 46h56" stroke="#fdd395" strokeWidth="5" />
      <path
        d="M16 44q1-12-4-15m7 15q0-12 5-19m33 19V31"
        stroke="#7ee1a0"
        strokeWidth="4"
      />
      <path d="m28 25 8 5q8-10 16 0-9 10-16 2l-8 5" fill="#ffa55a" />
      <circle cx="46" cy="30" r="1.5" fill="#403537" />
      <circle cx="53" cy="24" r="2" fill="#bdf7fa" />
    </>
  ),
};

export function DecorationArt({ item }: { item: Decoration }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 74 64"
      className="h-14 w-16 drop-shadow-md transition-transform group-hover:-translate-y-1 motion-reduce:transition-none"
    >
      {art[item]}
    </svg>
  );
}
