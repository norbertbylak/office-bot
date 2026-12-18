import {
  providerIds,
  type Provider,
  type LimitWindow,
} from "#shared/chat/providers";
import type { ChatProvider } from "./contract";
import { codexProvider } from "./codex/provider";
import { claudeProvider } from "./claude/provider";

const providers: Record<Provider, ChatProvider> = {
  codex: codexProvider,
  claude: claudeProvider,
};

export function onProviderUsage(
  listener: (provider: Provider, windows: LimitWindow[]) => void,
) {
  const cleanups = providerIds.map((id) =>
    providers[id].onUsage?.((windows) => listener(id, windows)),
  );
  return () => {
    for (const unsubscribe of cleanups) unsubscribe?.();
  };
}

export function shutdownProviders() {
  for (const provider of Object.values(providers)) provider.shutdown();
}

export function providerFor(provider: Provider) {
  if (!Object.hasOwn(providers, provider)) throw new Error("Unknown provider");
  return providers[provider];
}
