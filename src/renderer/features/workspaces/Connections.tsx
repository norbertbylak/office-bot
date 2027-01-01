import {
  ArrowRight,
  Check,
  ChevronRight,
  Clock3,
  Cloud,
  Copy,
  KeyRound,
  Laptop,
  LoaderCircle,
  Plus,
  QrCode,
  Server,
  ShieldCheck,
  Smartphone,
  Unplug,
  Wifi,
  X,
} from "lucide-react";
import { Dialog } from "radix-ui";
import { useEffect, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { Control, PairingState } from "@office-bot/shared";
import type { ConnectionCommand } from "#shared/workspace/bridge";
import { useWorkspaceQuery } from "../../shared/workspace/useWorkspaceQuery";
import { Button, IconButton } from "../../ui/Controls";
import { Introduction } from "./ConnectionArt";

interface ConnectionProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  office?: string;
  remote?: boolean;
}

const field =
  "h-11 min-w-0 flex-1 rounded-xl border border-line bg-rail px-3 text-sm text-ink outline-none focus:border-accent";
const primary =
  "inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-accent px-4 text-[13px] font-semibold text-stage transition hover:brightness-110 disabled:opacity-50";
const caption = "text-[13px] leading-5 text-muted";
const heading = "text-sm font-semibold text-ink";
const group =
  "divide-y divide-line overflow-hidden rounded-2xl border border-line bg-rail/60";

function ConnectionError() {
  const { t } = useTranslation();

  return (
    <p role="alert" className="text-[13px] text-coral">
      {t("remote.failure")}
    </p>
  );
}

interface VerifyProps {
  name: string;
  code: string;
  hint: string;
  children: ReactNode;
}

function Verify({ name, code, hint, children }: VerifyProps) {
  return (
    <div className="flex flex-col items-center gap-3 py-3 text-center">
      <ShieldCheck className="size-8 text-mint" />
      <h3 className="max-w-full text-lg font-semibold wrap-anywhere">{name}</h3>
      <p className={caption + " max-w-full wrap-anywhere"}>{hint}</p>
      <strong className="rounded-2xl border border-line bg-stage py-4 pr-5 pl-7 text-3xl tracking-[.28em] text-mint tabular-nums">
        {code}
      </strong>
      <div className="mt-2 flex items-center gap-3">{children}</div>
    </div>
  );
}

export function readConnection() {
  return window.officeBot.connections({ type: "status" });
}

function focusInvite(input: HTMLInputElement | null) {
  input?.focus();
}

function Hosts() {
  const { t } = useTranslation();
  const {
    data: state,
    failed,
    refresh,
  } = useWorkspaceQuery("desktop", readConnection);
  const [adding, setAdding] = useState(false);
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  async function apply(command: ConnectionCommand) {
    setBusy(true);
    setError(false);
    try {
      await window.officeBot.connections(command);
      if (command.type === "join") {
        setValue("");
      }
      refresh();
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    if (!state?.code) {
      return;
    }
    let live = true;
    let timer: number;
    async function poll() {
      try {
        const next = await window.officeBot.connections({ type: "poll" });
        if (live && next.code) {
          timer = window.setTimeout(() => void poll(), 1400);
        }
      } catch {
        if (live) {
          setError(true);
        }
      }
    }
    timer = window.setTimeout(() => void poll(), 1200);

    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [state?.code]);

  if (!state) {
    return failed ? (
      <ConnectionError />
    ) : (
      <p className={caption}>{t("live.loading")}</p>
    );
  }
  const saved = state.hosts.length > 0;

  let content: ReactNode;
  if (state.code) {
    content = (
      <Verify
        code={state.code}
        name={t("remote.match")}
        hint={t("remote.verify")}
      >
        <Button disabled={busy} onClick={() => void apply({ type: "cancel" })}>
          {t("station.cancel")}
        </Button>
      </Verify>
    );
  } else if (adding || !saved) {
    content = (
      <>
        <Introduction title={t("remote.add")}>
          <p>{t("remote.inviteHelp")}</p>
          <code className="mt-3 inline-block rounded-md border border-white/10 bg-white/5 px-2.5 py-1 text-[13px] text-accent">
            invite desktop
          </code>
        </Introduction>
        <form
          className="space-y-2"
          onSubmit={(event) => {
            event.preventDefault();
            if (value.trim() && !busy) {
              void apply({ type: "join", value: value.trim() });
            }
          }}
        >
          <label htmlFor="desktop-invite" className={heading}>
            {t("remote.invite")}
          </label>
          <div className="mt-2 flex gap-2.5">
            <input
              id="desktop-invite"
              ref={focusInvite}
              className={field + " [-webkit-text-security:disc]"}
              autoComplete="off"
              placeholder={t("remote.oneTime")}
              spellCheck={false}
              value={value}
              onChange={(event) => {
                setValue(event.target.value);
                setError(false);
              }}
            />
            <button
              className={primary}
              type="submit"
              disabled={!value.trim() || busy}
            >
              {t("remote.connect")}
              {busy ? (
                <LoaderCircle size={16} className="motion-safe:animate-spin" />
              ) : (
                <ArrowRight size={16} />
              )}
            </button>
          </div>
        </form>
        {saved && (
          <Button
            tone="ghost"
            disabled={busy}
            onClick={() => {
              setValue("");
              setAdding(false);
              setError(false);
            }}
          >
            {t("station.cancel")}
          </Button>
        )}
      </>
    );
  } else {
    content = (
      <>
        <Introduction title={t("remote.switchHost")}>
          <p>{t("remote.switchHelp")}</p>
          <button
            type="button"
            className={primary + " mt-4"}
            disabled={busy}
            onClick={() => {
              setError(false);
              setAdding(true);
            }}
          >
            <Plus size={16} />
            {t("remote.add")}
          </button>
        </Introduction>
        <div className={group}>
          <button
            type="button"
            disabled={busy || !state.active}
            onClick={() => void apply({ type: "local" })}
            className="flex min-h-16 w-full items-center gap-3 px-4 text-sm enabled:hover:bg-raised"
          >
            <Laptop size={19} className="text-accent" />
            {t(state.active ? "remote.local" : "remote.computer")}
            {state.active ? (
              <ChevronRight className="ml-auto text-muted" size={16} />
            ) : (
              <Check className="ml-auto text-mint" size={16} />
            )}
          </button>
          {state.hosts.map(({ host, endpoint }) => {
            const current = host === state.active;

            return (
              <div key={host} className="flex min-h-16 items-center gap-2 pr-3">
                <button
                  type="button"
                  disabled={busy || current}
                  onClick={() => void apply({ type: "open", host })}
                  className="flex min-h-16 min-w-0 flex-1 items-center gap-3 px-4 py-2 text-left text-sm enabled:hover:bg-raised"
                >
                  <Server size={19} className="shrink-0 text-lilac" />
                  <span className="min-w-0 wrap-anywhere">{endpoint}</span>
                  {current ? (
                    <span
                      className={
                        "ml-auto max-w-40 shrink-0 text-right text-xs " +
                        (state.state === "online" ? "text-mint" : "text-coral")
                      }
                    >
                      {t(`remote.${state.state}`)}
                    </span>
                  ) : (
                    <ChevronRight
                      className="ml-auto shrink-0 text-muted"
                      size={16}
                    />
                  )}
                </button>
                <IconButton
                  label={t("remote.forget")}
                  disabled={busy}
                  onClick={() => void apply({ type: "forget", host })}
                >
                  <Unplug />
                </IconButton>
              </div>
            );
          })}
        </div>
      </>
    );
  }

  return (
    <div className="space-y-5">
      {content}
      {(error || failed) && <ConnectionError />}
      {!state.persistent && (
        <p className="flex items-start gap-2 text-xs leading-4 text-muted">
          <KeyRound size={14} className="shrink-0" />
          {t("remote.temporary")}
        </p>
      )}
    </div>
  );
}

const copyLabels = {
  ready: "remote.copy",
  copied: "markdown.copied",
  failed: "markdown.copyFailed",
} as const;

interface ScanProps {
  offer: NonNullable<PairingState["invitation"]>;
  office: string;
  direct: boolean;
  cancel: () => void;
}

function Scan({ offer, office, direct, cancel }: ScanProps) {
  const { t } = useTranslation();
  const [now, setNow] = useState(Date.now);
  const [copy, setCopy] = useState<keyof typeof copyLabels>("ready");
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);

    return () => clearInterval(timer);
  }, []);
  const left = Math.max(0, Math.ceil((offer.expires - now) / 1000));

  return (
    <div className="flex items-center gap-7">
      <img
        src={offer.qr}
        alt={t("remote.qr")}
        className="size-60 shrink-0 rounded-2xl"
      />
      <div className="min-w-0">
        <h3 className="text-lg font-semibold wrap-anywhere">{office}</h3>
        <p className={caption + " mt-1.5"}>
          {t(direct ? "remote.scanWifi" : "remote.scan")}
        </p>
        <p className="my-4 flex items-center gap-1.5 text-[13px] font-medium text-accent tabular-nums">
          <Clock3 size={15} />
          {t("remote.expires", {
            time:
              Math.floor(left / 60) + ":" + String(left % 60).padStart(2, "0"),
          })}
        </p>
        <div className="flex flex-wrap gap-1">
          {!direct && (
            <Button
              disabled={!left}
              onClick={() =>
                void navigator.clipboard.writeText(offer.value).then(
                  () => setCopy("copied"),
                  () => setCopy("failed"),
                )
              }
            >
              {copy === "copied" ? <Check /> : <Copy />}
              {t(copyLabels[copy])}
            </Button>
          )}
          <Button tone="ghost" onClick={cancel}>
            {t("station.cancel")}
          </Button>
        </div>
      </div>
    </div>
  );
}

interface PairPhoneProps {
  office: string;
  state: PairingState;
  busy: boolean;
  onPair: (command: Control) => void;
}

function PairPhone({ office, state, busy, onPair }: PairPhoneProps) {
  const { t } = useTranslation();
  const [origin, setOrigin] = useState("");
  const configured = !!state.origin || state.direct;
  const direct = state.direct || !state.origin;

  function pair() {
    onPair(
      direct ? { type: "wifi" } : { type: "invite", origin: state.origin },
    );
  }

  return (
    <div className="space-y-4">
      <Introduction title={office} phone>
        <p>{t(direct ? "remote.wifi" : "remote.scope")}</p>
        <button
          type="button"
          className={primary + " mt-4"}
          disabled={busy}
          onClick={pair}
        >
          <QrCode size={17} />
          {t("remote.newPhone")}
        </button>
      </Introduction>
      {!configured && (
        <details className="group">
          <summary className="flex cursor-pointer items-center gap-2 text-[13px] text-muted hover:text-ink">
            <ChevronRight className="group-open:rotate-90" size={15} />
            {t("remote.advanced")}
          </summary>
          <form
            className="mt-4"
            onSubmit={(event) => {
              event.preventDefault();
              onPair({ type: "invite", origin: origin.trim() });
            }}
          >
            <label htmlFor="private-origin" className={heading}>
              {t("remote.origin")}
            </label>
            <div className="my-2 flex gap-2.5">
              <input
                id="private-origin"
                type="url"
                required
                className={field}
                value={origin}
                onChange={(event) => setOrigin(event.target.value)}
                placeholder="https://my-mac.example.ts.net"
              />
              <button
                type="submit"
                className={primary}
                disabled={busy || !origin.trim()}
              >
                {t("remote.useProxy")}
              </button>
            </div>
            <p className={caption}>{t("remote.network")}</p>
          </form>
        </details>
      )}
    </div>
  );
}

interface DevicesProps {
  office: string;
  remote: boolean;
}

function Devices({ office, remote }: DevicesProps) {
  const { t } = useTranslation();
  const [state, setState] = useState<PairingState>();
  const [grant, setGrant] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<"wifi" | "other">();

  // A Wi-Fi QR grants access on sight. Closing the dialog or switching tabs
  // cancels only this invitation, never a later one in the same office.
  const expires = state?.direct ? state.invitation?.expires : undefined;
  useEffect(() => {
    if (!expires) {
      return;
    }

    return () => {
      void window.officeBot
        .devices({ type: "cancel", expires })
        .catch(() => {});
    };
  }, [expires]);

  async function apply(command: Control) {
    setBusy(true);
    setError(undefined);
    try {
      setState(await window.officeBot.devices(command));
    } catch {
      setError(command.type === "wifi" ? "wifi" : "other");
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    if (busy) {
      return;
    }
    let live = true;
    let timer: number;
    async function refresh() {
      try {
        const next = await window.officeBot.devices({ type: "status" });
        if (live) {
          setState(next);
        }
      } catch {
        if (live) {
          setError("other");
        }
      }
      if (live) {
        timer = window.setTimeout(() => void refresh(), 2000);
      }
    }
    void refresh();

    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [busy]);

  if (!state) {
    return error ? (
      <ConnectionError />
    ) : (
      <p className={caption}>{t("live.loading")}</p>
    );
  }
  const offer = state.invitation;
  const pending = offer?.pending;
  const cancel = () => void apply({ type: "cancel" });
  let content: ReactNode;
  if (pending) {
    content = (
      <Verify
        code={pending.code}
        name={pending.device}
        hint={t("remote.compare", { office })}
      >
        <Button tone="ghost" disabled={busy} onClick={cancel}>
          {t("station.cancel")}
        </Button>
        <button
          type="button"
          className={primary}
          disabled={busy}
          onClick={() => void apply({ type: "approve", code: pending.code })}
        >
          <Check size={16} />
          {t("remote.approve")}
        </button>
      </Verify>
    );
  } else if (offer) {
    content = (
      <Scan
        offer={offer}
        direct={!!state.direct}
        key={offer.expires}
        office={office}
        cancel={cancel}
      />
    );
  } else {
    content = (
      <>
        <PairPhone
          office={office}
          state={state}
          busy={busy}
          onPair={(command) => void apply(command)}
        />
        {state.devices.length > 0 && (
          <section>
            <h3 className={heading + " mb-2.5"}>
              {t("remote.paired")}{" "}
              <span className="ml-1 text-muted">{state.devices.length}</span>
            </h3>
            <div className={group}>
              {state.devices.map((device) => (
                <div
                  key={device.id}
                  className="flex items-center gap-3 px-4 py-3"
                >
                  <span className="rounded-xl bg-lilac/10 p-2 text-lilac">
                    <Smartphone size={20} />
                  </span>
                  <span className="min-w-0 flex-1 text-sm font-medium wrap-anywhere">
                    {device.name}
                    <small className="block text-muted">
                      {device.id.slice(0, 8)}
                    </small>
                  </span>
                  {grant === device.id && !device.management ? (
                    <div className="flex-1 text-xs">
                      <p>{t("remote.managementHint", { office })}</p>
                      <Button
                        disabled={busy}
                        onClick={() => {
                          setGrant(undefined);
                          void apply({
                            type: "management",
                            id: device.id,
                            enabled: true,
                          });
                        }}
                      >
                        {t("remote.approve")}
                      </Button>
                      <Button tone="ghost" onClick={() => setGrant(undefined)}>
                        {t("station.cancel")}
                      </Button>
                    </div>
                  ) : (
                    <Button
                      tone="ghost"
                      disabled={busy}
                      onClick={() =>
                        device.management
                          ? void apply({
                              type: "management",
                              id: device.id,
                              enabled: false,
                            })
                          : setGrant(device.id)
                      }
                    >
                      {t(
                        device.management
                          ? "remote.stopManagement"
                          : "remote.management",
                      )}
                    </Button>
                  )}
                  <Button
                    disabled={busy}
                    tone="ghost"
                    className="hover:text-coral"
                    onClick={() =>
                      void apply({ type: "revoke", id: device.id })
                    }
                  >
                    {t("remote.revoke")}
                  </Button>
                </div>
              ))}
            </div>
          </section>
        )}
        {(state.origin || state.direct) && (
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
            <span className="flex min-w-0 items-center gap-2 wrap-anywhere">
              {state.direct && <Wifi size={16} />}
              {!state.direct &&
                (remote ? <Cloud size={16} /> : <Laptop size={16} />)}
              {state.direct ? t("remote.wifiActive") : state.origin}
            </span>
            {!remote && (
              <button
                type="button"
                className="py-2 hover:text-coral"
                disabled={busy}
                onClick={() => void apply({ type: "disable" })}
              >
                {t("remote.disable")}
              </button>
            )}
          </div>
        )}
      </>
    );
  }

  return (
    <div className="space-y-5">
      {content}
      {error === "other" && <ConnectionError />}
      {error === "wifi" && (
        <p role="alert" className="text-[13px] text-coral">
          {t("remote.wifiError")}
        </p>
      )}
    </div>
  );
}

export function ConnectionDialog({
  open,
  onOpenChange,
  office,
  remote = false,
}: ConnectionProps) {
  const { t } = useTranslation();
  const [tab, setTab] = useState<"hosts" | "phones">(
    office && !remote ? "phones" : "hosts",
  );

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/55 backdrop-blur-sm" />
        <Dialog.Content className="motion-safe:animate-space-in fixed top-1/2 left-1/2 z-50 max-h-[92vh] w-[min(608px,94vw)] -translate-1/2 overflow-auto rounded-3xl border border-line bg-panel text-ink shadow-2xl">
          <div className="flex items-center justify-between px-6 pt-5">
            <Dialog.Title className="text-[21px] font-semibold tracking-tight">
              {t("remote.title")}
            </Dialog.Title>
            <Dialog.Close
              aria-label={t("live.close")}
              className="grid size-8 place-items-center rounded-lg text-muted hover:bg-hover hover:text-ink"
            >
              <X size={17} />
            </Dialog.Close>
          </div>
          <Dialog.Description className="sr-only">
            {t("remote.description")}
          </Dialog.Description>
          {office && (
            <div className="mt-3 flex gap-5 border-b border-line px-6">
              {(["hosts", "phones"] as const).map((key) => (
                <button
                  key={key}
                  type="button"
                  aria-pressed={tab === key}
                  className="flex items-center gap-2 border-b-2 border-transparent py-3 text-sm font-medium text-muted transition hover:text-ink aria-pressed:border-accent aria-pressed:text-accent"
                  onClick={() => setTab(key)}
                >
                  {key === "hosts" ? (
                    <Cloud size={17} />
                  ) : (
                    <Smartphone size={17} />
                  )}
                  {t(`remote.${key}`)}
                </button>
              ))}
            </div>
          )}
          <div className="p-6">
            {office && tab === "phones" ? (
              <Devices office={office} remote={remote} />
            ) : (
              <Hosts />
            )}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
