export const providerIds = ["claude", "codex"] as const;

export type Provider = (typeof providerIds)[number];

export const defaultProvider: Provider = "codex";

export function isProvider(value: unknown): value is Provider {
  return providerIds.some((id) => id === value);
}

export type ConnectionState =
  | "ready"
  | "missing"
  | "login"
  | "failed"
  | "account"
  | "invalidResponse"
  | "timeout"
  | "networkError"
  | "limit";
export interface Connection {
  provider: Provider;
  state: ConnectionState;
  version: string | null;
}

export interface ModelSelection {
  id: string;
  effort: string;
  fast: boolean;
}

export interface AvailableModel {
  id: string;
  label: string;
  isDefault: boolean;
  efforts: string[];
  defaultEffort: string;
  supportsFast: boolean;
}

export interface LimitWindow {
  period: "fiveHours" | "week";
  remaining: number;
  resetsAt: number | null;
}

export interface ProviderInfo {
  version: string | null;
  models: AvailableModel[];
  windows: LimitWindow[];
}

export function validModelId(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^[a-zA-Z0-9][a-zA-Z0-9_.:[\]-]{0,127}$/.test(value)
  );
}
