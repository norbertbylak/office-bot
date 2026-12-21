import {
  type LucideIcon,
  BookOpen,
  Check,
  ChevronRight,
  CircleAlert,
  FilePenLine,
  MessageCircle,
  Search,
  Sparkles,
  Terminal,
  Wrench,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import type { Turn, WorkKind } from "#shared/chat/conversation";
import { MarkdownReply } from "../../../shared/markdown/MarkdownReply";

type Step = Turn["steps"][number];

const icons: Partial<Record<WorkKind, LucideIcon>> = {
  read: BookOpen,
  search: Search,
  command: Terminal,
  edit: FilePenLine,
  saved: Check,
  contact: MessageCircle,
  tool: Wrench,
  toolError: CircleAlert,
};

function groupSteps(steps: Step[]) {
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

const plural: Partial<Record<WorkKind, "reads" | "commands" | "tools">> = {
  read: "reads",
  command: "commands",
  tool: "tools",
};

const grouped = new Set<WorkKind>([
  "read",
  "search",
  "command",
  "edit",
  "tool",
  "saved",
]);

export function ActivityLog({ steps }: { steps: Step[] }) {
  const { t } = useTranslation();

  return (
    <ol className="ml-3.5 space-y-3 border-l border-line py-1.5 pl-4 text-xs leading-relaxed text-muted">
      {groupSteps(steps).map(({ first, count, details }) => {
        const { id, kind, detail } = first;
        if (kind === "comment" || kind === "summary") {
          return (
            <li
              key={id}
              className="flex items-start gap-2 text-[13px] text-lilac"
            >
              <Sparkles aria-hidden="true" className="mt-1 size-3.5 shrink-0" />
              <MarkdownReply text={detail} />
            </li>
          );
        }
        const Icon = icons[kind] ?? Check;
        const label = count > 1 ? (plural[kind] ?? kind) : kind;
        const heading = (
          <>
            <Icon aria-hidden="true" className="size-3.5 shrink-0" />
            <span className="wrap-anywhere">
              {t(`work.${label}`)}
              {count === 1 && detail && " · " + detail}
            </span>
            {count > 1 && (
              <span className="rounded-full bg-raised px-1.5 text-[11px] tabular-nums text-ink">
                {count}
              </span>
            )}
          </>
        );

        return (
          <li
            key={id}
            className={kind === "toolError" ? "text-coral" : undefined}
          >
            {count > 1 && details.length ? (
              <details className="group/tasks">
                <summary className="flex w-fit cursor-pointer list-none items-center gap-2 rounded hover:text-ink [&::-webkit-details-marker]:hidden">
                  {heading}
                  <ChevronRight
                    className="size-3 transition-transform group-open/tasks:rotate-90 motion-reduce:transition-none"
                    aria-hidden="true"
                  />
                </summary>
                <ul className="mt-1 space-y-0.5 pl-5">
                  {details.map((step) => (
                    <li key={step.id} className="wrap-anywhere">
                      {step.detail}
                    </li>
                  ))}
                </ul>
              </details>
            ) : (
              <div className="flex items-center gap-2">{heading}</div>
            )}
          </li>
        );
      })}
    </ol>
  );
}
