import { profileLimits } from "#shared/office/team";
import { workflowLimits } from "#shared/work/workflows";
import type { OfficeTool } from "./registry";

function excess(field: string, value: string | null, limit: number) {
  const actual = value?.length ?? 0;
  return actual > limit
    ? { code: "too_long", field, limit, actual }
    : undefined;
}

// Report correctable mistakes before requesting approval or committing a batch.
// Never copy the rejected content into the result or activity log.
export function inputIssue(tool: OfficeTool) {
  if (tool.name === "edit_agent") {
    return (
      excess("displayName", tool.displayName, profileLimits.agentName) ??
      excess("jobTitle", tool.jobTitle, profileLimits.jobTitle) ??
      excess("instructions", tool.instructions, profileLimits.instructions)
    );
  }
  if (tool.name === "create_agents") {
    for (const [i, agent] of tool.agents.entries()) {
      const nameError = excess(
        `agents[${i}].name`,
        agent.name,
        profileLimits.agentName,
      );
      if (nameError) return nameError;
      if ("specialist" in agent) continue;
      const error =
        excess(
          `agents[${i}].jobTitle`,
          agent.jobTitle,
          profileLimits.jobTitle,
        ) ??
        excess(
          `agents[${i}].instructions`,
          agent.instructions,
          profileLimits.instructions,
        );
      if (error) return error;
    }
  }
  if (tool.name === "edit_workflow") {
    const title = excess("title", tool.title, workflowLimits.name);
    if (title) return title;
    for (const [i, step] of (tool.steps ?? []).entries()) {
      const error = excess(
        `steps[${i}].prompt`,
        step.prompt,
        workflowLimits.prompt,
      );
      if (error) return error;
    }
  }
  return undefined;
}
