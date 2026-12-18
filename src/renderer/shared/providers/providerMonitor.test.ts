import { expect, it, vi } from "vitest";
import type { WorkspaceBridge } from "#shared/workspace/bridge";
import type { ProviderInfo } from "#shared/chat/providers";
import { monitorProviders, type Providers } from "./providerMonitor";

it("coalesces reads, preserves the last catalogue on IPC failure and ignores late replies after disposal", async () => {
  const info: ProviderInfo = { version: "1.0", models: [], windows: [] };
  const last = Promise.withResolvers<ProviderInfo>();
  const providerInfo = vi
    .fn<WorkspaceBridge["providerInfo"]>()
    .mockResolvedValueOnce(info)
    .mockResolvedValueOnce(info)
    .mockRejectedValueOnce(new Error("offline"))
    .mockRejectedValueOnce(new Error("offline"))
    .mockReturnValue(last.promise);
  const publish = vi.fn<(snapshot: Providers) => void>();
  const monitor = monitorProviders(
    { providerInfo, onProviderUsage: () => vi.fn() },
    publish,
  );
  await Promise.all([monitor.refresh(), monitor.refresh()]);
  expect(providerInfo).toHaveBeenCalledTimes(2);
  await monitor.refresh();
  expect(publish).toHaveBeenLastCalledWith({ codex: info, claude: info });
  const refreshing = monitor.refresh();
  monitor.dispose();
  last.resolve({ ...info, version: "2.0" });
  await refreshing;
  expect(publish).toHaveBeenCalledTimes(4);
});
