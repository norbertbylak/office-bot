import {
  Check,
  Cloud,
  Link2,
  Laptop,
  ShieldCheck,
  Smartphone,
  Unplug,
  X,
} from "lucide-react";
import { Dialog } from "radix-ui";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import type { Control, PairingState } from "@office-bot/shared";
import type { Connections, ConnectionCommand } from "#shared/workspace/bridge";
import { Button, IconButton } from "../../ui/Controls";

interface ConnectionProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  office?: string;
  remote?: boolean;
}

const field =
  "w-full rounded-xl border border-line bg-rail p-3 text-sm text-ink outline-none focus:border-accent";

function Hosts() {
  const { t } = useTranslation();
  const [state, setState] = useState<Connections>();
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  async function apply(command: ConnectionCommand) {
    setBusy(true);
    setError(false);
    try {
      setState(await window.officeBot.connections(command));
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    let live = true;
    void window.officeBot.connections({ type: "status" }).then(
      (data) => {
        if (live) {
          setState(data);
        }
      },
      () => setError(true),
    );

    return () => {
      live = false;
    };
  }, []);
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

  return (
    <div className="space-y-4">
      {state?.active && (
        <Button
          className="w-full"
          onClick={() => void apply({ type: "local" })}
        >
          <Laptop />
          {t("remote.local")}
        </Button>
      )}
      {state?.hosts.map((host) => (
        <div key={host.host} className="flex items-center gap-2">
          <Button
            className="min-w-0 flex-1 justify-start"
            disabled={busy || state.active === host.host}
            onClick={() => void apply({ type: "open", host: host.host })}
          >
            <Cloud />
            <span className="truncate">{host.endpoint}</span>
          </Button>
          <IconButton
            label={t("remote.forget")}
            onClick={() => void apply({ type: "forget", host: host.host })}
          >
            <Unplug />
          </IconButton>
        </div>
      ))}
      {state?.code ? (
        <div className="space-y-3 rounded-2xl bg-raised p-5 text-center">
          <ShieldCheck className="mx-auto text-mint" />
          <p className="text-sm">{t("remote.verify")}</p>
          <strong className="block text-3xl tracking-[.24em] text-mint tabular-nums">
            {state.code}
          </strong>
          <Button onClick={() => void apply({ type: "cancel" })}>
            {t("station.cancel")}
          </Button>
        </div>
      ) : (
        <form
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            void apply({ type: "join", value: value.trim() });
          }}
        >
          <p className="text-[13px] leading-5 text-muted">
            {t("remote.inviteHelp")}
          </p>
          <textarea
            className={field}
            rows={3}
            aria-label={t("remote.invite")}
            placeholder={t("remote.invite")}
            spellCheck={false}
            value={value}
            onChange={(event) => setValue(event.target.value)}
          />
          <Button
            className="w-full"
            type="submit"
            tone="primary"
            disabled={!value.trim() || busy}
          >
            <Link2 />
            {t("remote.connect")}
          </Button>
        </form>
      )}
      {state && !state.persistent && (
        <p className="text-xs text-muted">{t("remote.temporary")}</p>
      )}
      {error && (
        <p role="alert" className="text-sm text-coral">
          {t("remote.failure")}
        </p>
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
  const [origin, setOrigin] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  async function apply(command: Control) {
    setBusy(true);
    setError(false);
    try {
      setState(await window.officeBot.devices(command));
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }
  const offer = state?.invitation;
  useEffect(() => {
    if (busy) {
      return;
    }
    let live = true;
    async function refresh() {
      try {
        const next = await window.officeBot.devices({ type: "status" });
        if (live) {
          setState(next);
        }
      } catch {
        if (live) {
          setError(true);
        }
      }
    }
    void refresh();
    const timer = window.setInterval(() => void refresh(), 2000);

    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [busy]);

  return (
    <div className="space-y-4">
      <div className="flex items-start gap-3 text-sm">
        <span className="rounded-xl bg-mint/10 p-2 text-mint">
          <ShieldCheck size={18} />
        </span>
        <div>
          <h3 className="font-medium">{office}</h3>
          <p className="mt-1 text-[13px] leading-5 text-muted">
            {t("remote.scope")}
          </p>
        </div>
      </div>
      {offer ? (
        <div className="space-y-3 text-center">
          {offer.pending ? (
            <div className="space-y-3 rounded-xl bg-raised p-4">
              <p>{offer.pending.device}</p>
              <p className="text-xs text-muted">{t("remote.compare")}</p>
              <strong className="block text-3xl tracking-[.24em] text-mint">
                {offer.pending.code}
              </strong>
              <Button
                tone="primary"
                disabled={busy}
                onClick={() =>
                  void apply({ type: "approve", code: offer.pending!.code })
                }
              >
                <Check />
                {t("remote.approve")}
              </Button>
            </div>
          ) : (
            <>
              <img
                src={offer.qr}
                alt={t("remote.qr")}
                className="mx-auto size-56 rounded-2xl"
              />
              <p className="text-xs text-muted">{t("remote.scan")}</p>
              <Button
                onClick={() => void navigator.clipboard.writeText(offer.value)}
              >
                {t("remote.copy")}
              </Button>
            </>
          )}
          <Button tone="ghost" onClick={() => void apply({ type: "cancel" })}>
            {t("station.cancel")}
          </Button>
        </div>
      ) : (
        <form
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            void apply({
              type: "invite",
              origin: state?.origin || origin.trim(),
            });
          }}
        >
          {!state?.origin && (
            <>
              <p className="text-[13px] leading-5 text-muted">
                {t("remote.network")}
              </p>
              <input
                type="url"
                required
                className={field}
                value={origin}
                onChange={(event) => setOrigin(event.target.value)}
                aria-label={t("remote.origin")}
                placeholder="https://my-mac.example.ts.net"
              />
            </>
          )}
          <Button
            className="w-full"
            tone="primary"
            disabled={!state || busy}
            type="submit"
          >
            <Smartphone />
            {t("remote.newPhone")}
          </Button>
        </form>
      )}
      {state?.devices.map((device) => (
        <div
          key={device.id}
          className="flex items-center justify-between gap-2 rounded-xl bg-raised p-2 pl-3 text-sm"
        >
          {device.name}
          <Button onClick={() => void apply({ type: "revoke", id: device.id })}>
            {t("remote.revoke")}
          </Button>
        </div>
      ))}
      {state?.origin && (
        <p className="break-all text-center text-xs text-muted">
          {state.origin}
        </p>
      )}
      {state?.origin && !remote && (
        <Button tone="ghost" onClick={() => void apply({ type: "disable" })}>
          {t("remote.disable")}
        </Button>
      )}
      {error && (
        <p role="alert" className="text-sm text-coral">
          {t("remote.failure")}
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
  const [phone, setPhone] = useState(false);

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm" />
        <Dialog.Content className="fixed top-1/2 left-1/2 z-50 max-h-[92vh] w-[430px] -translate-1/2 overflow-auto rounded-3xl border border-line bg-panel p-6 text-ink shadow-2xl">
          <div className="mb-4 flex items-center justify-between">
            <Dialog.Title className="text-lg font-semibold">
              {t("remote.title")}
            </Dialog.Title>
            <Dialog.Close asChild>
              <IconButton label={t("station.cancel")}>
                <X />
              </IconButton>
            </Dialog.Close>
          </div>
          <Dialog.Description className="sr-only">
            {t("remote.scope")}
          </Dialog.Description>
          {office && (
            <div className="mb-5 flex gap-1 rounded-xl bg-rail p-1">
              <Button
                className="flex-1"
                tone={phone ? "ghost" : "neutral"}
                onClick={() => setPhone(false)}
              >
                <Cloud />
                {t("remote.hosts")}
              </Button>
              <Button
                className="flex-1"
                tone={phone ? "neutral" : "ghost"}
                onClick={() => setPhone(true)}
              >
                <Smartphone />
                {t("remote.phones")}
              </Button>
            </div>
          )}
          {phone && office ? (
            <Devices office={office} remote={remote} />
          ) : (
            <Hosts />
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
