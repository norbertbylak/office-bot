export const executionDefaults = {
  fullAccess: true,
  automatic: true,
};

export type ExecutionPolicy = typeof executionDefaults;
export type Capability = keyof ExecutionPolicy;

export interface ExecutionSettings {
  defaults: ExecutionPolicy;
  overrides: Record<string, Partial<ExecutionPolicy>>;
}

export type ExecutionChange = {
  kind: "execution";
  agentId?: string | undefined;
  capability: Capability;
  enabled: boolean | null;
};

export function agentPolicy(
  { defaults, overrides }: ExecutionSettings,
  agentId: string,
): ExecutionPolicy {
  return { ...defaults, ...overrides[agentId] };
}
