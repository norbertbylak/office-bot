import {
  providerIds,
  type LimitWindow,
  type Provider,
  type ProviderInfo,
} from "#shared/chat/providers";
import type { WorkspaceBridge } from "#shared/workspace/bridge";

export type Providers = Partial<Record<Provider, ProviderInfo>>;
type ProviderSource = Pick<WorkspaceBridge, "providerInfo" | "onProviderUsage">;

const empty: ProviderInfo = { models: [], windows: [], version: null };

function withUsage(info: ProviderInfo, update: LimitWindow[]) {
  const windows = new Map(info.windows.map((row) => [row.period, row]));
  for (const row of update) windows.set(row.period, row);
  return { ...info, windows: [...windows.values()] };
}

export function monitorProviders(
  source: ProviderSource,
  publish: (providers: Providers) => void,
) {
  let providers: Providers = {};
  const pending = new Map<Provider, LimitWindow[]>();

  function update(id: Provider, info: ProviderInfo) {
    providers = { ...providers, [id]: info };
    publish(providers);
  }

  const unsubscribe = source.onProviderUsage((id, windows) => {
    // Replay only updates newer than the in-flight catalogue request.
    pending.get(id)?.push(...windows);
    update(id, withUsage(providers[id] ?? empty, windows));
  });

  async function load(id: Provider) {
    if (pending.has(id)) return;
    const newer: LimitWindow[] = [];
    pending.set(id, newer);
    const info = await source
      .providerInfo(id)
      .catch(() => providers[id] ?? empty);
    if (!pending.delete(id)) return; // Disposed before the read finished.
    update(id, withUsage(info, newer));
  }

  return {
    async refresh() {
      await Promise.all(providerIds.map(load));
    },
    dispose() {
      unsubscribe();
      pending.clear();
    },
  };
}
