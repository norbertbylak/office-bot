import { useTranslation } from "react-i18next";
import { Popover } from "radix-ui";
import {
  BookOpen,
  Check,
  ChevronDown,
  CircleAlert,
  CircleHelp,
  CodeXml,
  Keyboard,
  MessagesSquare,
  RotateCw,
  ScanEye,
} from "lucide-react";
import type { Assignment } from "#shared/office/team";
import { PetPortrait } from "../../../shared/avatars/PetPortrait";
import type { Badge, FloorActivity } from "../activity";
import type { PetInteraction } from "../petInteraction";

const icons = {
  working: Keyboard,
  reading: BookOpen,
  writing: CodeXml,
  retrying: RotateCw,
  asking: MessagesSquare,
  answer: CircleHelp,
  review: ScanEye,
  failed: CircleAlert,
  finished: Check,
};

const colors: Partial<Record<Badge["state"], string>> = {
  answer: "bg-honey text-stage",
  failed: "bg-coral text-stage",
  asking: "bg-lilac text-stage",
};

interface StatusProps {
  assignments: readonly Assignment[];
  activity: FloorActivity;
  labels: PetInteraction["labels"];
  onSelect: (badge: Badge) => void;
  onOpenChat: (id: string) => void;
}

export function OfficeStatus({
  assignments,
  activity,
  labels,
  onSelect,
  onOpenChat,
}: StatusProps) {
  const { t } = useTranslation();
  const { badges, signals, requests } = activity;
  const names = new Map(assignments.map((a) => [a.agent.id, a.agent.name]));
  const working = signals.work.size;
  const available = assignments.length - working;
  const description = (badge: Badge) =>
    badge.partner
      ? t("floor.talking", { name: names.get(badge.partner) ?? "" })
      : t(`floor.${badge.state}`);
  const summary = t("floor.counts", {
    working: String(working),
    available: String(available),
    requests: String(requests.length),
  });

  return (
    <>
      {[...badges.values()].map((badge) => {
        const { state, agentId, ticket } = badge;
        const Icon = icons[state];
        const tone = colors[state] ?? "bg-panel text-ink";
        const task = ticket ? "TASK-" + ticket.id : "";
        const showTask =
          task &&
          signals.work.has(agentId) &&
          state !== "answer" &&
          state !== "retrying";
        const label = badge.partner ? names.get(badge.partner) : undefined;

        return (
          <button
            type="button"
            key={agentId}
            ref={(node) => {
              if (node) {
                labels.current.set(agentId, node);
              } else {
                labels.current.delete(agentId);
              }
            }}
            aria-label={[names.get(agentId), description(badge), task]
              .filter(Boolean)
              .join(" · ")}
            title={ticket?.title ?? description(badge)}
            className={`absolute top-0 left-0 flex max-w-32 items-center gap-1.5 rounded-xl border border-white/10 px-2.5 py-1 text-[11px] font-semibold shadow-lg hover:brightness-125 ${tone}`}
            onClick={() => onSelect(badge)}
          >
            <Icon
              size={13}
              className={`shrink-0 ${state === "finished" ? "text-usage" : ""}`}
            />
            <span className="truncate">
              {label ?? (showTask ? task : description(badge))}
            </span>
            <span
              aria-hidden
              className="absolute -bottom-1 left-1/2 size-2 -translate-x-1/2 rotate-45 rounded-br-sm bg-inherit"
            />
          </button>
        );
      })}
      <Popover.Root>
        <Popover.Trigger
          aria-label={summary}
          className="absolute top-4 left-4 flex h-9 max-w-[55%] items-center gap-2 rounded-full border border-line bg-panel/95 px-3 text-xs shadow-md hover:bg-raised"
        >
          <span
            className={`size-2 shrink-0 rounded-full ${working ? "bg-usage" : "bg-muted"}`}
          />
          <span className="truncate">
            {working
              ? t("floor.busy", { count: working })
              : t("floor.free", { count: available })}
          </span>
          {working > 0 && (
            <span className="hidden text-muted @lg:inline">
              {t("floor.free", { count: available })}
            </span>
          )}
          {requests.length > 0 && (
            <span className="flex items-center gap-1 text-honey">
              <CircleHelp size={13} />
              {requests.length}
            </span>
          )}
          <ChevronDown size={13} className="shrink-0 text-muted" />
        </Popover.Trigger>
        <Popover.Portal>
          <Popover.Content
            align="start"
            sideOffset={8}
            collisionPadding={14}
            aria-label={summary}
            className="z-40 max-h-[75vh] w-72 overflow-y-auto rounded-2xl border border-line bg-panel p-2 text-sm shadow-xl scrollbar-none"
          >
            {requests.map((request) => (
              <Popover.Close key={request.ticket.id} asChild>
                <button
                  type="button"
                  onClick={() => onSelect(request)}
                  className="mb-1 flex w-full items-center gap-2 rounded-xl bg-honey/10 p-2 text-xs text-honey hover:bg-honey/20"
                >
                  <CircleHelp size={14} className="shrink-0" />
                  <span className="truncate">
                    TASK-{request.ticket.id} · {request.ticket.title}
                  </span>
                </button>
              </Popover.Close>
            ))}
            {assignments.map(({ agent, avatarIndex }) => {
              const badge = badges.get(agent.id);

              return (
                <Popover.Close key={agent.id} asChild>
                  <button
                    type="button"
                    className="flex w-full items-center gap-2 rounded-xl px-2 py-2 text-left hover:bg-hover"
                    onClick={() =>
                      badge ? onSelect(badge) : onOpenChat(agent.id)
                    }
                  >
                    <PetPortrait index={avatarIndex} className="size-8" />
                    <span className="min-w-0 flex-1 truncate">
                      {agent.name}
                      <span className="block truncate text-xs text-muted">
                        {badge ? description(badge) : t("floor.available")}
                      </span>
                    </span>
                    {badge?.ticket && (
                      <span className="text-xs text-accent">
                        TASK-{badge.ticket.id}
                      </span>
                    )}
                  </button>
                </Popover.Close>
              );
            })}
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
    </>
  );
}
