import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Check, ChevronDown, Link2, Plus, Search, X } from "lucide-react";
import { Popover } from "radix-ui";
import { descendants, sameProject } from "#shared/work/dependencies";
import { ticketLimits, type Ticket } from "#shared/work/tickets";
import { StageMark } from "../../../shared/work/StageMark";
import { ticketSearch } from "../../../shared/work/ticketSearch";

interface DependenciesProps {
  tickets: Ticket[];
  current: number | undefined;
  project: string | null;
  selected: number[];
  disabled: boolean;
  onOpen: (ticket: Ticket) => void;
  onChange: (ids: number[]) => void;
}

export function Dependencies({
  tickets,
  current,
  project,
  selected,
  disabled,
  onOpen,
  onChange,
}: DependenciesProps) {
  const { t } = useTranslation();
  const [query, setQuery] = useState("");
  const excluded = current ? descendants(tickets, current) : new Set<number>();
  const matches = ticketSearch(query);
  const choices = tickets.filter(
    (ticket) =>
      !ticket.approval &&
      !excluded.has(ticket.id) &&
      sameProject(project, ticket.project) &&
      matches(ticket),
  );
  const toggle = (id: number) =>
    onChange(
      selected.includes(id)
        ? selected.filter((value) => value !== id)
        : [...selected, id],
    );

  if (disabled && !selected.length) {
    return null;
  }

  return (
    <details open={selected.length > 0} className="space-y-2 text-xs">
      <summary className="flex w-fit cursor-pointer list-none items-center gap-1.5 rounded-lg py-1 font-medium text-muted hover:text-ink">
        <Link2 size={14} />
        {t("jobs.depends")}
        <ChevronDown size={13} className="in-open:rotate-180" />
      </summary>
      <div>
        {!disabled && (
          <Popover.Root onOpenChange={() => setQuery("")}>
            <Popover.Trigger asChild>
              <button
                type="button"
                className="flex items-center gap-1 rounded-lg px-2 py-1 text-accent hover:bg-accent/10"
              >
                <Plus size={14} />
                {t("jobs.link")}
              </button>
            </Popover.Trigger>
            <Popover.Portal>
              <Popover.Content
                align="start"
                sideOffset={5}
                collisionPadding={14}
                className="z-50 w-80 max-w-[85vw] rounded-2xl border border-line bg-panel p-2 text-ink shadow-xl"
              >
                <label className="flex items-center gap-2 border-b border-line px-2 py-2 text-muted">
                  <Search size={16} />
                  <input
                    aria-label={t("jobs.search")}
                    placeholder={t("jobs.search")}
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    className="min-w-0 flex-1 text-sm outline-none"
                  />
                </label>
                <div className="mt-1 max-h-52 overflow-y-auto scrollbar-none">
                  {!choices.length && (
                    <p className="px-2 py-3 text-xs text-muted">
                      {t("jobs.linkEmpty")}
                    </p>
                  )}
                  {choices.map(({ id, title, status }) => {
                    const checked = selected.includes(id);

                    return (
                      <button
                        key={id}
                        type="button"
                        aria-pressed={checked}
                        disabled={
                          !checked && selected.length >= ticketLimits.proposals
                        }
                        onClick={() => toggle(id)}
                        title={title}
                        className="flex w-full items-center gap-2 rounded-xl p-2 text-left text-xs hover:bg-hover focus-visible:-outline-offset-2 aria-pressed:bg-accent/10"
                      >
                        <StageMark status={status} />
                        <span className="shrink-0 font-mono text-muted">
                          TASK-{id}
                        </span>
                        <span className="flex-1 truncate">{title}</span>
                        {checked && <Check size={15} className="text-accent" />}
                      </button>
                    );
                  })}
                </div>
              </Popover.Content>
            </Popover.Portal>
          </Popover.Root>
        )}
      </div>
      {selected.map((id) => {
        const ticket = tickets.find((row) => row.id === id);

        return (
          <div
            key={id}
            className="flex items-center gap-2 rounded-xl bg-raised pr-3"
          >
            <button
              type="button"
              disabled={!ticket}
              onClick={() => ticket && onOpen(ticket)}
              title={ticket?.title}
              className="flex min-w-0 flex-1 items-center gap-2 rounded-xl px-3 py-3 text-left enabled:hover:bg-hover enabled:hover:underline disabled:text-muted"
            >
              <StageMark status={ticket?.status ?? "blocked"} />
              <span className="shrink-0 font-mono text-accent">TASK-{id}</span>
              <span className="truncate">{ticket?.title}</span>
            </button>
            {!disabled && (
              <button
                type="button"
                aria-label={t("jobs.remove") + " TASK-" + id}
                onClick={() => toggle(id)}
                className="rounded-md p-1 text-muted hover:bg-hover hover:text-ink"
              >
                <X size={14} />
              </button>
            )}
          </div>
        );
      })}
    </details>
  );
}
