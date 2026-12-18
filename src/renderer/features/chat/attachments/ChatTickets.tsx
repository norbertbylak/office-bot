import { officeOwnerId } from "#shared/office/team";
import { scheduleLabel } from "../../../shared/work/scheduleLabel";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  MessageCircle,
  Play,
  Ticket as TicketIcon,
  Workflow,
  X,
} from "lucide-react";
import type { Assignment } from "#shared/office/team";
import type { WorkBoard } from "#shared/work/board";
import { revisionOf } from "#shared/work/revision";
import { TicketPlan } from "./TicketPlan";
import type { Ticket } from "#shared/work/tickets";
import { ticketSearch } from "../../../shared/work/ticketSearch";
import type { ChatWorkIndex } from "./chatWork";
import { PetPortrait } from "../../../shared/avatars/PetPortrait";
import { Button, IconButton } from "../../../ui/Controls";
import { StageMark } from "../../../shared/work/StageMark";
import {
  Sheet,
  field,
  useWorkAction,
  WorkError,
} from "../../../shared/work/WorkUI";

export interface ChatWork {
  board: WorkBoard | undefined;
  assignments: readonly Assignment[];
  onTicket: (item: Ticket) => void;
  onFlows: () => void;
  onChat: (agentId: string) => void;
}

interface ResultProps extends Omit<ChatWork, "board"> {
  index: ChatWorkIndex;
  turn: string;
  flowId: number | undefined;
  addedAgentIds: string[] | undefined;
  updatedTicketIds: number[] | undefined;
}

export function ChatResults({
  index,
  flowId,
  addedAgentIds,
  updatedTicketIds,
  onChat,
  assignments,
  turn,
  onTicket,
  onFlows,
}: ResultProps) {
  const { t } = useTranslation();
  const { submit, error, pending } = useWorkAction();
  const tasks = [
    ...index.created(turn),
    ...index.attached(updatedTicketIds ?? []),
  ];
  const flow = index.workflow(turn, flowId);
  const queue = tasks.filter(
    (item) =>
      item.status === "backlog" &&
      item.agentId &&
      item.agentId !== officeOwnerId,
  );
  const joined = assignments.filter(({ agent }) =>
    addedAgentIds?.includes(agent.id),
  );
  if (!joined.length && !tasks.length && !flow) {
    return null;
  }

  return (
    <div className="divide-y divide-line rounded-2xl border border-line bg-raised/40 text-xs">
      {joined.length > 0 && (
        <p className="px-3 py-2 text-muted">{t("work.teamAdded")}</p>
      )}
      {joined.map(({ agent, avatarIndex }) => (
        <button
          key={agent.id}
          type="button"
          className="flex w-full items-center gap-2.5 px-3 py-2 text-left hover:bg-hover/50"
          onClick={() => onChat(agent.id)}
          aria-label={t("station.chatWith", { name: agent.name })}
        >
          <PetPortrait
            index={avatarIndex}
            className="size-8 shrink-0 object-contain"
          />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-medium">
              {agent.name}
            </span>
            <span className="block truncate text-muted">{agent.jobTitle}</span>
          </span>
          <MessageCircle size={16} className="text-muted" />
        </button>
      ))}
      <TicketPlan
        tasks={tasks}
        updated={Boolean(updatedTicketIds)}
        assignments={assignments}
        index={index}
        onTicket={onTicket}
      />
      {queue.length > 0 && (
        <div className="p-2">
          <Button
            disabled={pending}
            onClick={() =>
              submit({
                type: "queue",
                tickets: queue.map(revisionOf),
              })
            }
          >
            <Play />
            {t("jobs.queueAll", { count: queue.length })}
          </Button>
        </div>
      )}
      {flow && (
        <button
          type="button"
          className="flex w-full items-center gap-2 p-3 text-left hover:text-accent"
          onClick={onFlows}
        >
          <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-accent/10 text-accent">
            <Workflow size={17} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-medium">
              {flow.name}
            </span>
            <span className="block truncate text-muted">
              {scheduleLabel(flow, t)}
              {flow.schedule !== "manual" &&
                flow.next === null &&
                " · " + t("jobs.paused")}
            </span>
          </span>
          <span aria-hidden="true" className="text-base text-muted">
            ↗
          </span>
        </button>
      )}
      {error && <WorkError />}
    </div>
  );
}

interface PickerProps {
  tickets: Ticket[];
  onChoose: (id: number) => void;
  onClose: () => void;
}

export function TicketPicker({ tickets, onChoose, onClose }: PickerProps) {
  const { t } = useTranslation();
  const [query, setQuery] = useState("");
  const items = tickets.filter(ticketSearch(query));

  return (
    <Sheet title={t("jobs.choose")} onClose={onClose}>
      <input
        type="search"
        className={field}
        value={query}
        aria-label={t("jobs.search")}
        placeholder={t("jobs.search")}
        onChange={(event) => setQuery(event.target.value)}
      />
      <div className="mt-3 max-h-80 overflow-y-auto scrollbar-none">
        {!items.length && (
          <p className="py-2 text-sm text-muted">{t("jobs.none")}</p>
        )}
        {items.map((item) => (
          <button
            type="button"
            key={item.id}
            onClick={() => onChoose(item.id)}
            className="flex w-full items-center gap-2 rounded-lg p-2 text-sm hover:bg-raised"
          >
            <StageMark status={item.status} />
            <span className="shrink-0 font-mono text-xs text-muted">
              TASK-{item.id}
            </span>
            <span className="truncate">{item.title}</span>
          </button>
        ))}
      </div>
    </Sheet>
  );
}

interface ChipProps {
  items: Ticket[];
  onRemove?: (id: number) => void;
  onTicket?: (item: Ticket) => void;
}

export function TicketChips({ items, onRemove, onTicket }: ChipProps) {
  const { t } = useTranslation();
  if (!items.length) {
    return null;
  }

  return (
    <div
      className={
        "flex flex-wrap gap-1 " +
        (onTicket ? "justify-end" : "max-h-28 overflow-y-auto scrollbar-none")
      }
    >
      {items.map((item) => (
        <span
          className="flex max-w-full items-center gap-1 rounded-xl border border-line bg-panel/70 px-2 py-1 text-xs"
          key={item.id}
        >
          <button
            type="button"
            disabled={!onTicket}
            className="flex min-w-0 items-center gap-1.5 py-1"
            title={item.title}
            onClick={() => onTicket?.(item)}
          >
            <TicketIcon size={14} className="shrink-0 text-accent" />
            <span className="shrink-0">TASK-{item.id}</span>
            <span className="truncate text-muted">{item.title}</span>
          </button>
          {onRemove && (
            <IconButton
              className="size-5"
              label={t("desk.removeFile", { name: item.title })}
              onClick={() => onRemove(item.id)}
            >
              <X />
            </IconButton>
          )}
        </span>
      ))}
    </div>
  );
}
