import { useCallback, useState } from "react";
import { ConversationStamp } from "../../shared/work/ConversationStamp";
import { MessageCircle, Plus, Search, X } from "lucide-react";

import { useTranslation } from "react-i18next";
import type { Goal } from "#shared/work/board";
import type { Conversation } from "#shared/chat/conversation";
import { DeleteAgent } from "./DeleteAgent";
import type { DeleteResult } from "../../ui/DeleteButton";
import { mira, type AgentProfile, type Assignment } from "#shared/office/team";
import { AgentProfileDialog } from "./AgentProfileDialog";
import { PetPortrait } from "../../shared/avatars/PetPortrait";
import { useWorkspaceQuery } from "../../shared/workspace/useWorkspaceQuery";
import { useDraftStore } from "../../shared/workspace/drafts";
import { Button } from "../../ui/Controls";

interface TeamPanelProps {
  goals: Goal[] | undefined;
  assignments: readonly Assignment[];
  onRemove: (id: string) => Promise<DeleteResult>;
  onAdd: (profile: AgentProfile) => void;
  filter: string | undefined;
  onFilterAgent: (id: string | undefined) => void;
  onOpenChat: (id: string) => void;
  onOpenConversation: (conversation: Conversation) => void;
}

const tile =
  "flex w-16 shrink-0 flex-col items-center gap-1.5 rounded-xl border border-transparent px-1 py-2 text-xs hover:bg-hover focus-visible:-outline-offset-2 aria-pressed:border-accent/50 aria-pressed:bg-raised";
const portrait =
  "grid size-10 shrink-0 place-items-center rounded-xl bg-raised";

export function TeamPanel({
  goals,
  assignments,
  filter,
  onRemove,
  onAdd,
  onFilterAgent,
  onOpenChat,
  onOpenConversation,
}: TeamPanelProps) {
  const { t } = useTranslation();
  const [query, setQuery] = useState("");
  const term = query.trim().toLowerCase();
  const ticket = /^task-\d+$/.test(term) ? Number(term.slice(5)) : undefined;
  const readHistory = useCallback(
    () => window.officeBot.history(ticket),
    [ticket],
  );
  const { data: history, failed } = useWorkspaceQuery("history", readHistory);
  const drafts = useDraftStore();
  const members = new Map(
    assignments.map((assignment) => [assignment.agent.id, assignment]),
  );
  const selected = filter && members.get(filter);
  const plans = Map.groupBy(goals ?? [], (goal) => goal.thread);
  const rows = history?.flatMap((conversation) => {
    const member = members.get(conversation.agentId);
    if (!member || (filter && conversation.agentId !== filter)) {
      return [];
    }
    const draft = drafts.read(`chat:${conversation.thread}`);
    const text =
      draft?.text.trim() ||
      draft?.references[0] ||
      conversation.draftFile ||
      (draft?.tickets[0] && "TASK-" + draft.tickets[0]);
    const plan = plans.get(conversation.thread);
    const title =
      plan?.find((item) => item.title.toLowerCase().includes(term))?.title ||
      conversation.title ||
      (text ? t("teamHistory.draft", { text }) : "");

    if (
      !ticket &&
      term &&
      ![title, conversation.title, member.agent.name].some((value) =>
        value.toLowerCase().includes(term),
      )
    ) {
      return [];
    }

    return title ? [{ conversation, member, title }] : [];
  });

  const groups = groupHistory(rows ?? [], Boolean(filter || term));

  return (
    <section className="flex h-full min-h-0 flex-col">
      <ul
        aria-label={t("station.team")}
        className="flex shrink-0 gap-1 overflow-x-auto border-b border-line/60 px-3 py-3 scrollbar-none"
      >
        <li>
          <AgentProfileDialog
            assignments={assignments}
            mode="add"
            initial={{
              name: "",
              avatarIndex: assignments.length,
            }}
            onSave={onAdd}
            trigger={
              <button type="button" className={tile}>
                <span className={portrait}>
                  <Plus size={19} />
                </span>
                {t("teamHistory.add")}
              </button>
            }
          />
        </li>
        {assignments.map(({ agent, avatarIndex }) => (
          <li key={agent.id}>
            <button
              type="button"
              title={[agent.name, agent.jobTitle].filter(Boolean).join(" · ")}
              className={tile}
              aria-pressed={filter === agent.id}
              onClick={() =>
                onFilterAgent(filter === agent.id ? undefined : agent.id)
              }
            >
              <span className={portrait}>
                <PetPortrait
                  index={avatarIndex}
                  className="size-9 object-contain"
                />
              </span>
              <span className="max-w-full truncate">{agent.name}</span>
            </button>
          </li>
        ))}
      </ul>
      <div className="flex min-h-12 shrink-0 items-center justify-between gap-2 px-4 pt-2">
        <h2 className="text-sm font-semibold">{t("teamHistory.title")}</h2>
        {selected && (
          <button
            type="button"
            onClick={() => onFilterAgent(undefined)}
            className="ml-auto inline-flex min-w-0 items-center gap-1 rounded-full bg-raised px-2 py-1 text-xs text-muted hover:text-ink"
            aria-label={t("teamHistory.clear")}
          >
            <span className="truncate">{selected.agent.name}</span>
            <X size={12} className="shrink-0" />
          </button>
        )}
        {selected && selected.agent.id !== mira.id && (
          <DeleteAgent
            name={selected.agent.name}
            onConfirm={() => onRemove(selected.agent.id)}
          />
        )}
      </div>
      <label className="mx-4 my-2 flex items-center gap-2 rounded-xl border border-line bg-stage/40 px-3 py-2 text-muted focus-within:border-accent/60">
        <Search size={15} />
        <input
          type="search"
          className="min-w-0 flex-1 bg-transparent text-[13px] text-ink outline-none placeholder:text-muted"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          aria-label={t("teamHistory.search")}
          placeholder={t("teamHistory.search")}
        />
      </label>
      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-3 scrollbar-none">
        {failed && (
          <p role="alert" className="p-2 text-sm text-muted">
            {t("live.storageError")}
          </p>
        )}
        {!failed && !history && (
          <p role="status" className="p-2 text-sm text-muted">
            {t("live.loading")}
          </p>
        )}
        {rows?.length === 0 && (
          <div className="space-y-3 px-2 py-4 text-sm text-muted">
            <p>{t(term ? "teamHistory.noResults" : "teamHistory.empty")}</p>
            {selected && (
              <Button onClick={() => onOpenChat(selected.agent.id)}>
                <MessageCircle />
                {t("station.chatWith", { name: selected.agent.name })}
              </Button>
            )}
          </div>
        )}
        <ul aria-label={t("teamHistory.title")}>
          {groups.map(({ main, workers }) => (
            <li key={main.conversation.thread}>
              <HistoryLink
                row={main}
                ticket={Boolean(ticket)}
                onOpen={onOpenConversation}
              />
              {workers.length > 0 && (
                <details className="mb-1 ml-5 border-l border-line pl-2">
                  <summary className="w-fit cursor-pointer py-1 text-xs text-muted hover:text-ink">
                    {t("teamHistory.activity", { count: workers.length })}
                  </summary>
                  {workers.map((row) => (
                    <HistoryLink
                      key={row.conversation.thread}
                      row={row}
                      ticket
                      onOpen={onOpenConversation}
                    />
                  ))}
                </details>
              )}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

interface HistoryRow {
  conversation: Conversation;
  member: Assignment;
  title: string;
}

function groupHistory(rows: HistoryRow[], showAll: boolean) {
  const available = new Map(rows.map((row) => [row.conversation.thread, row]));
  const grouped = Map.groupBy(rows, ({ conversation }) => {
    const parent = conversation.planThread;

    return !showAll && parent && available.has(parent)
      ? parent
      : conversation.thread;
  });

  return Array.from(grouped, ([thread, items]) => {
    const main = available.get(thread)!;

    return { main, workers: items.filter((item) => item !== main) };
  });
}

interface HistoryLinkProps {
  row: HistoryRow;
  ticket: boolean;
  onOpen: (conversation: Conversation) => void;
}

function HistoryLink({ row, ticket, onOpen }: HistoryLinkProps) {
  const { conversation, member, title } = row;

  return (
    <button
      type="button"
      onClick={() => onOpen(conversation)}
      title={title}
      className="flex w-full min-w-0 items-center gap-2.5 rounded-xl px-2 py-2.5 text-left hover:bg-hover"
    >
      <PetPortrait
        index={member.avatarIndex}
        className="size-7 shrink-0 object-contain"
      />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium">{title}</span>
        {conversation.last?.preview &&
          (ticket || title.startsWith("TASK-")) && (
            <span className="block truncate text-xs text-muted">
              {conversation.last.preview}
            </span>
          )}
        <span className="mt-0.5 flex flex-wrap items-center justify-between gap-x-2 text-xs text-muted">
          <span className="truncate">{member.agent.name}</span>
          <ConversationStamp last={conversation.last} />
        </span>
      </span>
    </button>
  );
}
