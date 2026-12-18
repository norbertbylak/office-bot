import { tmpdir } from "node:os";
import { ConfigurationFailure, ProviderFailure } from "./contract";
import { executable } from "./cli/local-cli";
import {
  defaultProvider,
  providerIds,
  type Connection,
  type ConnectionState,
  type Provider,
} from "#shared/chat/providers";
import { cliVersion } from "./discovery";
import { providerFor } from "./index";

// Collapse simultaneous reads (rail and model picker) or sign-ins for the
// same provider. A settled request, including a failure, is never cached.
function singleFlight<T>(request: (provider: Provider) => Promise<T>) {
  const running = new Map<Provider, Promise<T>>();
  return (provider: Provider) => {
    const existing = running.get(provider);
    if (existing) return existing;
    const pending = request(provider).finally(() => running.delete(provider));
    running.set(provider, pending);
    return pending;
  };
}

export function providerAccounts(signal: AbortSignal) {
  return {
    check: singleFlight(async (id): Promise<ConnectionState> => {
      const checkSignal = AbortSignal.any([signal, AbortSignal.timeout(6000)]);
      try {
        const file = await executable(id);
        await providerFor(id).requireLogin(file, tmpdir(), checkSignal);
        return "ready";
      } catch (error) {
        if (checkSignal.aborted && !signal.aborted) return "timeout";
        if (error instanceof ConfigurationFailure) return "account";
        if (error instanceof ProviderFailure) {
          const { status } = error;
          if (
            status === "login" ||
            status === "missing" ||
            status === "invalidResponse" ||
            status === "networkError" ||
            status === "limit" ||
            status === "timeout"
          )
            return status;
        }
        return "failed";
      }
    }),
    version: singleFlight(async (id) => {
      const file = await executable(id);
      return cliVersion(
        file,
        AbortSignal.any([signal, AbortSignal.timeout(3000)]),
      );
    }),
    readInfo: singleFlight((id) => providerFor(id).readInfo(signal)),
    signIn: singleFlight(async (id) => {
      const provider = providerFor(id);
      if (!provider.signIn) throw new ProviderFailure("login");
      await provider.signIn(signal);
    }),
  };
}

const loginOrder = [
  defaultProvider,
  ...providerIds.filter((id) => id !== defaultProvider),
];

export async function checkConnections(
  accounts: Pick<ReturnType<typeof providerAccounts>, "check" | "version">,
  showAll: boolean,
) {
  // Normal launches stop at the first available provider. The welcome screen needs both rows.
  const statuses = new Map<Provider, ConnectionState>();
  if (!showAll) {
    for (const provider of loginOrder) {
      const state = await accounts.check(provider);
      if (state === "ready") return { provider };
      statuses.set(provider, state);
    }
  }
  const connections = await Promise.all(
    loginOrder.map(async (provider): Promise<Connection> => {
      const [state, version] = await Promise.all([
        statuses.get(provider) ?? accounts.check(provider),
        accounts.version(provider).catch(() => null),
      ]);
      return { provider, state, version };
    }),
  );
  return { connections };
}
