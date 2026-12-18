import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Plus, Sparkles, Workflow as FlowIcon } from "lucide-react";
import type { Ticket } from "#shared/work/tickets";
import type { FlowDraft, Workflow } from "#shared/work/workflows";
import { workflowTemplates } from "./templates";
import { scheduleLabel } from "../../shared/work/scheduleLabel";
import {
  Heading,
  pageStyle,
  contentStyle,
  type WorkProps,
} from "../../shared/work/WorkUI";
import { Button } from "../../ui/Controls";
import { WorkflowEditor } from "./WorkflowEditor";
import { WorkflowCard } from "./WorkflowCard";

interface Props extends WorkProps {
  onTicket: (ticket: Ticket) => void;
}

export function Workflows({
  board,
  assignments,
  manager,
  locations,
  onPlan,
  onChat,
  onTicket,
}: Props) {
  const { t } = useTranslation();
  const [editor, setEditor] = useState<FlowDraft | Workflow>();
  const { blank, templates } = workflowTemplates(assignments, t);
  const runsByFlow = Map.groupBy(board.runs, (run) => run.flowId);

  return (
    <section className={pageStyle}>
      <div className={contentStyle}>
        <Heading icon={FlowIcon} title={t("jobs.flows")}>
          <Button onClick={onPlan}>
            <Sparkles />
            {t("jobs.ask", { name: manager })}
          </Button>
          <Button tone="primary" onClick={() => setEditor(blank)}>
            <Plus />
            {t("jobs.newFlow")}
          </Button>
        </Heading>
        {board.workflows.map((flow) => (
          <WorkflowCard
            key={flow.id}
            flow={flow}
            runs={runsByFlow.get(flow.id) ?? []}
            assignments={assignments}
            onChat={onChat}
            onTicket={onTicket}
            tickets={board.tickets}
            onEdit={() => setEditor(flow)}
          />
        ))}
        <div className="space-y-3">
          {!board.workflows.length && (
            <div className="py-3">
              <h2 className="text-lg font-medium">{t("jobs.emptyFlow")}</h2>
              <p className="mt-1 text-sm text-muted">
                {t("jobs.intro", { name: manager })}
              </p>
            </div>
          )}
          <h3 className="text-xs font-medium text-muted">
            {t("jobs.templates")}
          </h3>
          <div className="grid gap-3 @lg:grid-cols-3">
            {templates.map(({ Icon, color, draft }) => (
              <button
                type="button"
                key={draft.name}
                className="group flex flex-col gap-1 rounded-2xl border border-line/70 bg-panel p-4 text-left hover:border-muted/60 hover:bg-raised"
                onClick={() => setEditor(draft)}
              >
                <span className="mb-4 flex w-full items-center justify-between">
                  <Icon size={20} className={color} />
                  <Plus size={16} className="text-muted group-hover:text-ink" />
                </span>
                <span className="text-sm font-medium">{draft.name}</span>
                <span className="text-xs text-muted">
                  {scheduleLabel(draft, t)}
                </span>
              </button>
            ))}
          </div>
        </div>
        {editor && (
          <WorkflowEditor
            initial={editor}
            locations={locations}
            assignments={assignments}
            onClose={() => setEditor(undefined)}
          />
        )}
      </div>
    </section>
  );
}
