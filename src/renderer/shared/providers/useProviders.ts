import { useEffect, useState } from "react";
import { monitorProviders, type Providers } from "./providerMonitor";

const refreshIntervalMs = 3 * 60_000;

export function useProviders() {
  const [providers, setProviders] = useState<Providers>({});

  useEffect(() => {
    const monitor = monitorProviders(window.officeBot, setProviders);
    function refreshVisible() {
      if (!document.hidden) void monitor.refresh();
    }

    refreshVisible();
    const timer = window.setInterval(refreshVisible, refreshIntervalMs);
    document.addEventListener("visibilitychange", refreshVisible);
    return () => {
      document.removeEventListener("visibilitychange", refreshVisible);
      window.clearInterval(timer);
      monitor.dispose();
    };
  }, []);

  return providers;
}
