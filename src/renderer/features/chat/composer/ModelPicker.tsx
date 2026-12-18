import { Check, ChevronDown, Circle } from "lucide-react";
import { Popover } from "radix-ui";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  providerIds,
  defaultProvider,
  type AvailableModel,
  type ModelSelection,
  type Provider,
} from "#shared/chat/providers";
import type { Agent } from "#shared/office/team";
import type { Providers } from "../../../shared/providers/providerMonitor";
import { ProviderMark } from "../../../shared/providers/ProviderMark";
import { providerDetails } from "../../../shared/providers/providerDetails";

export interface ModelPickerProps {
  agent: Agent;
  providers: Providers;
  onSelectModel: (provider: Provider, selection: ModelSelection) => void;
}

function defaultSelection(model: AvailableModel): ModelSelection {
  return { id: model.id, effort: model.defaultEffort, fast: false };
}

export function ModelPicker({
  agent,
  providers,
  onSelectModel,
}: ModelPickerProps) {
  const { t } = useTranslation();
  const provider = agent.provider ?? defaultProvider;
  const [browsing, setBrowsing] = useState(provider);
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const catalog = providers[provider]?.models;
  const current = agent.model
    ? catalog?.find((model) => model.id === agent.model?.id)
    : catalog?.find((model) => model.isDefault);
  const modelName = current?.label ?? agent.model?.id;
  const providerName = providerDetails[provider].name;
  const name = modelName ? `${providerName} · ${modelName}` : providerName;
  const selection = agent.model ?? (current && defaultSelection(current));
  const info = providers[browsing];
  const matches = info?.models.filter((model) =>
    (model.label + " " + model.id)
      .toLowerCase()
      .includes(search.trim().toLowerCase()),
  );
  let emptyMessage: string = t("live.loading");
  if (info) {
    emptyMessage = t(
      info.models.length ? "models.noMatch" : "models.unavailable",
    );
  }
  function effortLabel(value: string) {
    return t("models.efforts." + value, { defaultValue: value });
  }

  return (
    <Popover.Root
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        setBrowsing(provider);
        setSearch("");
      }}
    >
      <Popover.Trigger
        ref={trigger}
        type="button"
        className="ml-auto flex min-w-0 items-center gap-1.5 rounded-lg px-1.5 py-1 text-[13px] hover:bg-hover data-[state=open]:bg-hover"
        aria-label={t("models.choose", { name })}
      >
        <ProviderMark provider={provider} />
        <span className="truncate">{modelName ?? providerName}</span>
        {selection?.effort && (
          <span className="hidden shrink-0 text-muted @[340px]:inline">
            · {effortLabel(selection.effort)}
          </span>
        )}
        <ChevronDown size={12} className="shrink-0 text-muted" />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          side="top"
          align="end"
          sideOffset={8}
          collisionPadding={10}
          aria-label={t("models.title")}
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            searchInput.current?.focus();
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            trigger.current?.form?.querySelector("textarea")?.focus();
          }}
          className="z-50 flex w-[min(360px,94vw)] max-h-[min(470px,var(--radix-popover-content-available-height))] overflow-hidden rounded-2xl border border-line bg-panel text-sm shadow-xl"
        >
          <div
            className="flex shrink-0 flex-col gap-1 border-r border-line/60 bg-rail p-1.5"
            role="group"
            aria-label={t("live.provider")}
          >
            {providerIds.map((item) => (
              <button
                key={item}
                type="button"
                aria-pressed={browsing === item}
                onClick={() => {
                  setBrowsing(item);
                  setSearch("");
                }}
                className="grid size-10 place-items-center rounded-xl border border-transparent hover:bg-hover aria-pressed:border-line aria-pressed:bg-raised"
                aria-label={providerDetails[item].name}
                title={providerDetails[item].name}
              >
                <ProviderMark provider={item} className="size-5" />
              </button>
            ))}
          </div>
          <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-2 p-3">
            <header className="px-1">
              <h3 className="font-semibold">
                {providerDetails[browsing].name}
              </h3>
              <p className="text-xs text-muted">
                {providerDetails[browsing].cli} CLI {info?.version}
              </p>
            </header>
            <input
              ref={searchInput}
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              aria-label={t("models.search")}
              placeholder={t("models.search")}
              className="shrink-0 rounded-lg bg-raised px-3 py-2"
            />
            <div className="min-h-0 overflow-y-auto">
              {matches?.map((model) => {
                const selected =
                  browsing === provider && selection?.id === model.id;

                return (
                  <button
                    key={model.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => {
                      if (!selected) {
                        onSelectModel(browsing, defaultSelection(model));
                      }
                      setOpen(false);
                    }}
                    className="flex min-h-9 w-full items-center gap-2 rounded-lg px-2 text-left hover:bg-hover"
                  >
                    {selected ? (
                      <Check size={16} />
                    ) : (
                      <Circle size={16} className="text-muted/60" />
                    )}
                    <span className="min-w-0 flex-1 truncate">
                      {model.label}
                    </span>
                    {model.isDefault && (
                      <small className="text-muted">
                        {t("models.default")}
                      </small>
                    )}
                  </button>
                );
              })}
              {!matches?.length && (
                <p role="status" className="p-2 text-xs text-muted">
                  {emptyMessage}
                </p>
              )}
            </div>
            {browsing === provider &&
              current &&
              selection &&
              (current.efforts.length > 0 || current.supportsFast) && (
                <div className="space-y-2 border-t border-line pt-2">
                  {current.efforts.length > 0 && (
                    <label className="flex items-center justify-between gap-2 text-muted">
                      {t("models.effort")}
                      <select
                        className="rounded-lg bg-raised px-2 py-1 text-ink"
                        value={selection.effort}
                        onChange={(event) =>
                          onSelectModel(provider, {
                            ...selection,
                            effort: event.target.value,
                          })
                        }
                      >
                        {!current.defaultEffort && (
                          <option value="">{t("models.default")}</option>
                        )}
                        {current.efforts.map((value) => (
                          <option key={value} value={value}>
                            {effortLabel(value)}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  {current.supportsFast && (
                    <label className="flex items-center justify-between text-muted">
                      {t("models.fast")}
                      <input
                        type="checkbox"
                        role="switch"
                        checked={selection.fast}
                        onChange={(event) =>
                          onSelectModel(provider, {
                            ...selection,
                            fast: event.target.checked,
                          })
                        }
                        className="relative h-5 w-9 cursor-pointer appearance-none rounded-full bg-hover after:absolute after:top-0.5 after:left-0.5 after:size-4 after:rounded-full after:bg-ink checked:bg-accent checked:after:translate-x-4"
                      />
                    </label>
                  )}
                </div>
              )}
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
