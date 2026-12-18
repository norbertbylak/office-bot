import type { Agent } from "#shared/office/team";
import type { WorkStep } from "#shared/chat/conversation";
import type { WorkAnswer } from "#shared/work/board";
import { answerFormats } from "../providers/answer";
import type { ChatProvider } from "../providers/contract";
import { consultationWorkspace } from "../workspace/agent-workspace";
import type { InvalidPlan } from "../work/tickets/dependencies";
import type { TurnClock } from "./turn-clock";
import { renderPrompt } from "./prompts/render";

// A single read-only repair with no native session or office tools. Never replay
// the original request, which may have already affected files or other tools.
export async function repairPlan(
  tickets: NonNullable<WorkAnswer["tickets"]>,
  error: InvalidPlan,
  directory: string,
  agent: Agent,
  provider: Pick<ChatProvider, "sendMessage">,
  clock: TurnClock,
  activity: (step: WorkStep) => void,
) {
  const result = await provider.sendMessage({
    workspace: consultationWorkspace(directory),
    response: answerFormats.repair,
    prompt: renderPrompt("repair", { tickets, error: error.message }),
    model: agent.model,
    signal: clock.signal,
    progress: clock.progress,
    bind: () => {},
    activity,
  });
  const corrected = result.dependencies;
  if (corrected?.length !== tickets.length) throw error;
  let repaired = false;
  return tickets.map((ticket, i) => {
    const before = ticket.after ?? [];
    const after = corrected[i]!;
    const removed = before.filter((key) => !after.includes(key));
    const added = after.filter((key) => !before.includes(key));
    if (removed.length || added.length) {
      if (
        repaired ||
        removed.length !== 1 ||
        !error.permits(i, removed[0]!) ||
        added.length > 1 ||
        added.some((key) => !/^step-[1-9]\d*$/i.test(key))
      )
        throw error;
      repaired = true;
    }
    return { ...ticket, after };
  });
}
