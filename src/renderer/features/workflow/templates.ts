import type { TFunction } from "i18next";
import { Coffee, Files, GitPullRequest } from "lucide-react";
import { officeManager, type Assignment } from "#shared/office/team";
import type { FlowDraft } from "#shared/work/workflows";

export function workflowTemplates(team: readonly Assignment[], t: TFunction) {
  const agentId = officeManager(team).id;
  const reviewer =
    team.find(({ agent }) => agent.id !== agentId)?.agent.id ?? agentId;
  const blank: FlowDraft = {
    name: "",
    schedule: "manual",
    time: "09:00",
    minutes: 5,
    steps: [{ prompt: "", agentId, approval: false }],
  };
  const templates = [
    {
      Icon: GitPullRequest,
      color: "text-lilac",
      draft: {
        ...blank,
        name: t("jobs.check"),
        schedule: "interval",
        steps: [{ agentId, prompt: t("jobs.checkPrompt"), approval: false }],
      },
    },
    {
      Icon: Coffee,
      color: "text-accent",
      draft: {
        ...blank,
        name: t("jobs.digest"),
        schedule: "weekdays",
        steps: [{ agentId, prompt: t("jobs.digestPrompt"), approval: false }],
      },
    },
    {
      Icon: Files,
      color: "text-usage",
      draft: {
        ...blank,
        name: t("jobs.pair"),
        steps: [
          { agentId, prompt: t("jobs.pairPrompt"), approval: false },
          { agentId: reviewer, prompt: t("jobs.pairReview"), approval: true },
        ],
      },
    },
  ] satisfies { Icon: typeof Coffee; color: string; draft: FlowDraft }[];
  return { blank, templates };
}
