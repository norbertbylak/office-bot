import {
  ArrowUpRight,
  ArrowRight,
  CircleCheck,
  Check,
  ChevronDown,
  Copy,
  LoaderCircle,
  RefreshCw,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import type { Connection, Provider } from "#shared/chat/providers";
import { ProviderMark } from "../../shared/providers/ProviderMark";
import { providerDetails } from "../../shared/providers/providerDetails";
import { Button, IconButton } from "../../ui/Controls";

const installers = {
  codex: { url: "https://developers.openai.com/codex/cli/", brew: "codex" },
  claude: { url: "https://code.claude.com/docs/en/setup", brew: "claude-code" },
};

function Command({ text }: { text: string }) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setFailed(false);
      setCopied(true);
    } catch {
      setFailed(true);
    }
  }

  return (
    <>
      <div className="flex items-center justify-between gap-2 rounded-lg bg-shadow/60 py-1 pr-1 pl-3">
        <code className="select-all text-xs text-cream">{text}</code>
        <IconButton
          label={t(copied ? "startup.copied" : "startup.copy")}
          onClick={() => void copy()}
        >
          {copied ? <Check className="text-mint" /> : <Copy />}
        </IconButton>
      </div>
      {failed && <p role="alert">{t("startup.copyFailed")}</p>}
    </>
  );
}

interface SetupActionProps {
  provider: Provider;
  state: Exclude<Connection["state"], "ready">;
  connecting: boolean;
  onConnect: () => void;
}

function SetupAction({
  provider,
  state,
  connecting,
  onConnect,
}: SetupActionProps) {
  const { t } = useTranslation();
  const details = providerDetails[provider];
  const { url, brew } = installers[provider];
  const [linkFailed, setLinkFailed] = useState(false);
  const login = state === "login" || state === "account";
  const install =
    state === "missing" && navigator.userAgent.includes("Macintosh");

  const instructions = {
    missing: install ? "startup.brew" : "startup.install",
    login:
      provider === "claude" ? "startup.claudeTerminal" : "startup.terminal",
    failed:
      provider === "claude" ? "startup.claudeFailed" : "startup.unavailable",
    account: "startup.accountHint",
    timeout: "startup.timeoutHint",
    networkError: "startup.networkHint",
    limit: "startup.limitHint",
    invalidResponse: "startup.responseHint",
  } as const;

  return (
    <div
      id={`setup-${provider}`}
      className="welcome-in space-y-3 px-4 pb-4 [@media(max-height:680px)]:space-y-2 [@media(max-height:680px)]:pb-2 text-[13px] leading-5 text-muted"
    >
      {login && provider === "codex" && (
        <Button
          tone="primary"
          className="h-10 w-full"
          disabled={connecting}
          onClick={onConnect}
        >
          {connecting && <LoaderCircle className="motion-safe:animate-spin" />}
          {connecting
            ? t("startup.connecting")
            : t("startup.signIn", { name: details.name })}
        </Button>
      )}
      <p>{t(instructions[state], { cli: details.cli })}</p>
      {(install || login) && (
        <Command
          key={state}
          text={login ? details.login : `brew install --cask ${brew}`}
        />
      )}
      <button
        type="button"
        className="inline-flex items-center gap-1 text-accent hover:underline"
        onClick={() =>
          void window.officeBot
            .openWebLink(url)
            .catch(() => setLinkFailed(true))
        }
      >
        {t("startup.guide", { cli: details.cli })}
        <ArrowUpRight size={14} />
      </button>
      {linkFailed && (
        <p role="alert" className="select-all">
          {url}
        </p>
      )}
    </div>
  );
}

interface RequirementsProps {
  connections: Connection[];
  firstRun: boolean;
  onCheck: (action?: "check" | "continue") => Promise<void>;
}

export function Requirements({
  connections,
  firstRun,
  onCheck,
}: RequirementsProps) {
  const { t } = useTranslation();
  const ready = connections.some((row) => row.state === "ready");
  const [selected, setSelected] = useState<Provider | undefined>(() =>
    ready
      ? undefined
      : (
          connections.find(
            (row) => row.state === "login" || row.state === "account",
          ) ?? connections[0]
        )?.provider,
  );
  const [entering, setEntering] = useState(false);
  const [checking, setChecking] = useState(false);
  const [connecting, setConnecting] = useState<Provider>();
  const [failed, setFailed] = useState(false);

  const refresh = useCallback(() => {
    setChecking(true);
    void onCheck().finally(() => setChecking(false));
  }, [onCheck]);

  useEffect(() => {
    window.addEventListener("focus", refresh);

    return () => window.removeEventListener("focus", refresh);
  }, [refresh]);

  async function connect(provider: Provider) {
    setConnecting(provider);
    setFailed(false);
    try {
      await window.officeBot.connect(provider);
    } catch {
      setFailed(true);
    } finally {
      await onCheck();
      setConnecting(undefined);
    }
  }

  return (
    <div className="welcome-in">
      <h1 className="text-[30px] font-semibold tracking-tight">
        {t(ready ? "startup.welcome" : "startup.title")}
      </h1>
      <p className="mt-2 mb-4 text-sm leading-5 text-pretty text-muted [@media(max-height:680px)]:my-1">
        {t(ready ? "startup.readySubtitle" : "startup.subtitle")}
      </p>
      <div className="space-y-2 text-left">
        {connections.map(({ provider, state, version }) => {
          const expanded = state !== "ready" && selected === provider;

          return (
            <div
              key={provider}
              className={`rounded-2xl border bg-panel shadow-lg shadow-black/10 transition-colors ${expanded ? "border-accent/40" : "border-line hover:border-muted/60"}`}
            >
              <button
                type="button"
                className="flex w-full items-center gap-3 rounded-2xl p-4 text-left [@media(max-height:680px)]:py-2"
                disabled={state === "ready"}
                aria-expanded={state === "ready" ? undefined : expanded}
                aria-controls={expanded ? `setup-${provider}` : undefined}
                onClick={() => {
                  setSelected(expanded ? undefined : provider);
                  setFailed(false);
                }}
              >
                <ProviderMark provider={provider} className="size-6" />
                <span className="flex-1 text-sm font-medium">
                  {providerDetails[provider].name}
                  <span className="block text-xs font-normal text-muted">
                    {providerDetails[provider].cli}
                    {version && " · " + version}
                  </span>
                </span>
                {state === "ready" ? (
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-usage">
                    <CircleCheck size={16} />
                    {t("startup.ready")}
                  </span>
                ) : (
                  <>
                    <span className="text-xs text-muted">
                      {connecting === provider
                        ? t("startup.connecting")
                        : t(`startup.${state}`)}
                    </span>
                    <ChevronDown
                      size={16}
                      className={`text-muted transition-transform ${expanded ? "rotate-180" : ""}`}
                    />
                  </>
                )}
              </button>
              {expanded && (
                <SetupAction
                  provider={provider}
                  state={state}
                  connecting={!!connecting}
                  onConnect={() => void connect(provider)}
                />
              )}
            </div>
          );
        })}
      </div>
      {failed && !ready && (
        <p role="alert" className="mt-3 text-sm text-coral">
          {t("startup.authFailed")}
        </p>
      )}
      <button
        type="button"
        className="mt-2 inline-flex items-center gap-2 rounded-lg px-3 py-2 text-[13px] font-medium text-muted hover:bg-raised hover:text-ink"
        disabled={checking || entering}
        onClick={refresh}
      >
        <RefreshCw
          size={14}
          className={checking ? "motion-safe:animate-spin" : ""}
        />
        {t(checking ? "startup.checking" : "startup.check")}
      </button>
      {firstRun && (
        <Button
          tone="primary"
          className="mt-2 h-11 w-full"
          disabled={!ready || checking || entering}
          onClick={() => {
            setEntering(true);
            void onCheck("continue").finally(() => setEntering(false));
          }}
        >
          {t("startup.continue")}
          {entering ? (
            <LoaderCircle className="motion-safe:animate-spin" />
          ) : (
            <ArrowRight />
          )}
        </Button>
      )}
    </div>
  );
}
