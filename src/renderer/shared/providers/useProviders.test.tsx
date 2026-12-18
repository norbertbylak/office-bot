// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import type { ProviderInfo } from "#shared/chat/providers";
import type { WorkspaceBridge } from "#shared/workspace/bridge";
import { useProviders } from "./useProviders";

it("keeps live usage when a slower catalog read returns an older weekly value", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  let resolve!: (value: ProviderInfo) => void;
  const catalog = new Promise<ProviderInfo>((done) => {
    resolve = done;
  });
  let publish!: Parameters<WorkspaceBridge["onProviderUsage"]>[0];
  const unsubscribe = vi.fn();
  vi.stubGlobal("officeBot", {
    providerInfo: () => catalog,
    onProviderUsage(callback) {
      publish = callback;

      return unsubscribe;
    },
  } satisfies Pick<WorkspaceBridge, "providerInfo" | "onProviderUsage">);
  function Probe() {
    const { codex } = useProviders();

    return (
      <span>
        {codex?.version} {codex?.windows.map((w) => w.remaining).join(",")}
      </span>
    );
  }
  const host = document.createElement("div");
  const root = createRoot(host);
  try {
    act(() => root.render(<Probe />));
    act(() =>
      publish("codex", [{ period: "week", remaining: 82, resetsAt: null }]),
    );
    await act(async () => {
      resolve({
        version: "1.2.3",
        models: [],
        windows: [
          { period: "fiveHours", remaining: 70, resetsAt: null },
          { period: "week", remaining: 92, resetsAt: null },
        ],
      });
      await catalog;
    });
    expect(host.textContent).toBe("1.2.3 70,82");
  } finally {
    act(() => root.unmount());
    vi.unstubAllGlobals();
  }
  expect(unsubscribe).toHaveBeenCalledOnce();
});
