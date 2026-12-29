// A skill describes a method and the tools that can help. It grants no access.
export type SkillTool = "images" | "files" | "project" | "desktop";

interface Skill {
  instructions: string;
  tools: SkillTool[];
}

export const skills = {
  visualReview: {
    instructions:
      "For a design comparison, identify the reference, implementation, viewport and state. Match elements by purpose. Trace the primary action, then check contrast, alignment and spacing. For each finding give the location, visible difference, user impact and a check. If a design link is inaccessible, ask for a frame export and a matching screenshot.",
    tools: ["images", "desktop"],
  },
  interactionTest: {
    instructions:
      "Follow one task from entry to confirmation. Include keyboard navigation, a narrow window and a recoverable error. Record the last working step, expected state, actual state and evidence. With still images alone, label behavior as untested and give a reproducible check.",
    tools: ["images", "desktop", "project"],
  },
  synthesis: {
    instructions:
      "Assign each observation a source ID. Group by the problem it describes, merge duplicates and keep a counterexample for each disputed theme. Show distinct source counts and link the strongest example.",
    tools: ["files"],
  },
  evidence: {
    instructions:
      "Build a short claim-to-source table for the decision. Prefer primary material, cite a location for each key claim, note dates, and mark gaps or conflicts before recommending an option.",
    tools: ["files", "project"],
  },
  planning: {
    instructions:
      "Turn each agreed outcome into an action with an owner, dependency, due date and observable completion check. Preserve unknowns, separate proposals and identify the first unblocked action.",
    tools: ["files"],
  },
  debugging: {
    instructions:
      "Reproduce the reported symptom with the smallest safe input. Trace it through the caller and state owner, isolate the first incorrect transition and identify a regression check that fails before the fix and passes afterwards.",
    tools: ["project", "files"],
  },
  verification: {
    instructions:
      "Find the project's documented checks. Select a focused check and an adjacent regression case. Run only permitted checks in an appropriate workspace and record exact results, failures and unverified assumptions.",
    tools: ["project"],
  },
  writing: {
    instructions:
      "Identify the reader, their goal and the next action. Lead with the outcome, use the vocabulary in the examples, then read the draft for unsupported promises. Separate copy from review notes.",
    tools: ["files"],
  },
  analysis: {
    instructions:
      "Inspect units, missing values, duplicates, time windows and denominators before comparing groups. Recompute the largest change from raw rows and show the arithmetic, including a zero-baseline check.",
    tools: ["files", "project"],
  },
  triage: {
    instructions:
      "Extract environment, symptoms, impact and what was already tried. Distinguish the reported issue from a suspected cause. Give one reversible next step and identify the smallest missing detail that would change the advice.",
    tools: ["files", "images"],
  },
  releaseNotes: {
    instructions:
      "Check the release boundary against the supplied log or project history. Group changes by user-visible outcome, flag migrations and exclude unshipped work. Keep verification notes separate.",
    tools: ["project", "files"],
  },
} satisfies Record<string, Skill>;

export type SkillId = keyof typeof skills;

export function toolsForSkills(ids: readonly SkillId[]) {
  return [...new Set<SkillTool>(ids.flatMap((id) => skills[id].tools))];
}
