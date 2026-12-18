import { Tooltip } from "radix-ui";
import { useTranslation } from "react-i18next";
import type { Provider, ProviderInfo } from "#shared/chat/providers";
import { ProviderMark } from "../../shared/providers/ProviderMark";
import { providerDetails } from "../../shared/providers/providerDetails";

interface ProviderUsageProps {
  provider: Provider;
  info?: ProviderInfo | undefined;
}

const ringRadii = { week: 15.5, fiveHours: 11.5 };

function UsageRings({ provider, info }: ProviderUsageProps) {
  return (
    <span
      aria-hidden="true"
      className="relative grid size-[34px] place-items-center"
    >
      <svg
        viewBox="0 0 34 34"
        fill="none"
        strokeWidth="2"
        className="absolute inset-0 -rotate-90"
      >
        {info?.windows.map(({ period, remaining }) => (
          <g key={period}>
            <circle
              cx="17"
              cy="17"
              r={ringRadii[period]}
              stroke="currentColor"
              className="text-line"
            />
            <circle
              cx="17"
              cy="17"
              r={ringRadii[period]}
              pathLength="100"
              strokeDasharray={`${remaining} 100`}
              strokeLinecap="round"
              stroke="currentColor"
              className="text-usage"
            />
          </g>
        ))}
      </svg>
      <ProviderMark provider={provider} className="size-3.5" />
    </span>
  );
}

export function ProviderUsage({ provider, info }: ProviderUsageProps) {
  const { t, i18n } = useTranslation();
  const label = t("rail.usage", { provider: providerDetails[provider].name });

  return (
    <Tooltip.Root delayDuration={250}>
      <Tooltip.Trigger asChild>
        <button
          type="button"
          aria-label={label}
          className="grid size-9 place-items-center rounded-full hover:bg-hover focus-visible:bg-hover"
        >
          <UsageRings provider={provider} info={info} />
        </button>
      </Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content
          side="right"
          align="end"
          sideOffset={10}
          collisionPadding={8}
          className="z-50 w-64 rounded-xl border border-line bg-panel p-3 text-xs shadow-xl"
        >
          <div className="mb-3 flex items-center justify-between">
            <strong className="text-sm font-semibold">{label}</strong>
            <span className="text-muted">{info?.version}</span>
          </div>
          <div className="space-y-3">
            {!info?.windows.length && (
              <p className="text-muted">
                {t(info ? "rail.limitsUnavailable" : "live.loading")}
              </p>
            )}
            {info?.windows.map(({ period, remaining, resetsAt }) => (
              <div key={period}>
                <div className="flex items-baseline justify-between">
                  <span>{t(`rail.${period}`)}</span>
                  <span className="font-medium tabular-nums">
                    {t("rail.remaining", { percent: String(remaining) })}
                  </span>
                </div>
                <div
                  aria-hidden="true"
                  className="my-1.5 h-1 overflow-hidden rounded-full bg-line"
                >
                  <div
                    className="h-full rounded-full bg-usage"
                    style={{ width: `${remaining}%` }}
                  />
                </div>
                {resetsAt !== null && (
                  <span className="text-muted">
                    {t("rail.resetsAt", {
                      time: new Intl.DateTimeFormat(i18n.language, {
                        weekday: "short",
                        hour: "numeric",
                        minute: "2-digit",
                      }).format(resetsAt),
                    })}
                  </span>
                )}
              </div>
            ))}
          </div>
        </Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}
