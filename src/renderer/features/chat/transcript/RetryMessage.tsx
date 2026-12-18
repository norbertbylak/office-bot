import { useState } from "react";
import { RotateCcw } from "lucide-react";
import { useTranslation } from "react-i18next";
import { retryMode, type Turn } from "#shared/chat/conversation";
import type { Provider } from "#shared/chat/providers";
import type { ThreadAddress } from "#shared/workspace/locations";
import { providerDetails } from "../../../shared/providers/providerDetails";
import { Button } from "../../../ui/Controls";

interface RetryProps {
  turn: Turn;
  address: ThreadAddress;
  provider: Provider;
}

export function RetryMessage({ turn, address, provider }: RetryProps) {
  const { t } = useTranslation();
  const [signedIn, setSignedIn] = useState(false);
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const login =
    turn.status === "login" &&
    provider === "codex" &&
    provider === turn.provider &&
    !signedIn;

  const loginLabel = pending
    ? t("live.signingIn")
    : t("live.signIn", {
        provider: providerDetails[provider].signIn,
      });

  async function retry() {
    if (!login && retryMode(turn) === "confirm" && !confirm) {
      setConfirm(true);

      return;
    }
    setPending(true);
    setFailed(false);
    try {
      if (login) {
        await window.officeBot.signIn(address);
        setSignedIn(true);
      } else {
        await window.officeBot.retryMessage(address, turn.id, confirm);
      }
    } catch {
      setFailed(true);
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="space-y-2 px-4 py-2 text-xs text-muted">
      {address.project !== turn.project ? (
        <p>{t("live.retryProject")}</p>
      ) : (
        <>
          {confirm && <p role="status">{t("live.retryWarning")}</p>}
          <div className="flex items-center gap-2">
            <Button disabled={pending} onClick={() => void retry()}>
              {!login && <RotateCcw size={14} />}
              {login
                ? loginLabel
                : t(confirm ? "live.retryConfirm" : "live.retry")}
            </Button>
            {confirm && (
              <button
                type="button"
                disabled={pending}
                className="px-2 py-1 hover:text-ink"
                onClick={() => setConfirm(false)}
              >
                {t("live.cancelRetry")}
              </button>
            )}
          </div>
          {failed && <p role="alert">{t("live.retryFailed")}</p>}
        </>
      )}
    </div>
  );
}
