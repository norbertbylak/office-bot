const grouped = new Set<string>([
  "read",
  "search",
  "command",
  "edit",
  "tool",
  "saved",
]);

export function groupSteps<Step extends { kind: string; detail: string }>(
  steps: readonly Step[],
) {
  const groups: { first: Step; count: number; details: Step[] }[] = [];
  for (const step of steps) {
    if (step.kind === "session" || step.kind === "resume") {
      continue;
    }
    const previous = groups.at(-1);
    if (previous?.first.kind === step.kind && grouped.has(step.kind)) {
      previous.count++;
      if (step.detail) {
        previous.details.push(step);
      }
    } else {
      groups.push({
        first: step,
        count: 1,
        details: step.detail ? [step] : [],
      });
    }
  }

  return groups;
}

export function workedSeconds(start?: number | null, end?: number | null) {
  return start == null || end == null
    ? null
    : Math.max(0, Math.round((end - start) / 1000));
}
