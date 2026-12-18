import type { WorkspaceBridge } from "#shared/workspace/bridge";

declare global {
  interface Window {
    officeBot: WorkspaceBridge;
  }
}
