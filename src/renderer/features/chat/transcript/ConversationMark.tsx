/* A static, stippled loop used as the empty conversation mark. */
const strands = Array.from({ length: 17 }, (_, strand) => {
  const radius = 0.26;
  const phase = (2 * Math.PI * strand) / 17;
  const points = Array.from({ length: 145 }, (_, step) => {
    const angle = (step * Math.PI) / 72;
    const band = 1 + radius * Math.cos(phase + 2 * angle);
    const x = band * Math.cos(angle);
    const y =
      0.53 * band * Math.sin(angle) +
      0.48 * Math.sin(2 * angle) +
      radius * Math.sin(phase + 2 * angle);

    return `${(64 + x * 42).toFixed(2)},${(54 + y * 36).toFixed(2)}`;
  });

  return { phase, path: points.join(" ") };
});

export function ConversationMark() {
  return (
    <svg
      viewBox="0 0 128 108"
      className="mx-auto mb-4 w-24 -rotate-[20deg] text-stone-300"
      aria-hidden="true"
    >
      {strands.map(({ phase, path }) => (
        <polyline
          key={phase}
          points={path}
          fill="none"
          stroke="currentColor"
          strokeWidth="1.2"
          strokeDasharray=".24 2.45"
          strokeLinecap="round"
          opacity={0.58 + Math.cos(phase) * 0.24}
        />
      ))}
    </svg>
  );
}
