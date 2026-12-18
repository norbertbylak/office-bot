import { useTranslation } from "react-i18next";
import { defaultProvider, type Provider } from "#shared/chat/providers";
import type { FailureReason } from "#shared/work/tickets";
import { providerDetails } from "../providers/providerDetails";

interface ReasonProps {
  reason: FailureReason;
  provider: Provider | undefined;
}

export function FailureMessage({
  reason,
  provider = defaultProvider,
}: ReasonProps) {
  const { t } = useTranslation();
  if (reason === "access" || reason === "start" || reason === "inputs") {
    return t(`jobs.${reason}`);
  }
  if (reason === "stopped") {
    return t("jobs.stoppedByUser");
  }
  if (reason === "failed") {
    return t("jobs.failedAttempt");
  }
  const { cli, login } = providerDetails[provider];

  return t(`live.${reason}`, { provider: cli, login });
}
