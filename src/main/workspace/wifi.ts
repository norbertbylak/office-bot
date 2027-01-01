import { execFileSync } from "node:child_process";
import { networkInterfaces } from "node:os";
import { privateIPv4 } from "@office-bot/shared";

export function wifiAddress(interfaces = networkInterfaces()) {
  // Prefer Wi-Fi when Ethernet is also connected. Skip tunnels and bridges.
  const entries = Object.entries(interfaces).filter(([name]) =>
    /^(en\w*|eth\d+|wl\w*|wi-fi.*|ethernet.*)$/i.test(name),
  );
  const priority = (name: string) => (/^(wl|wi-fi|en0$)/i.test(name) ? 0 : 1);
  entries.sort(([a], [b]) => priority(a) - priority(b));
  for (const [, addresses] of entries) {
    const found = addresses?.find(
      (item) =>
        !item.internal &&
        item.family === "IPv4" &&
        privateIPv4.safeParse(item.address).success,
    );
    if (found) return found.address;
  }
  return undefined;
}

// macOS already advertises this name over Bonjour. The pinned certificate
// identifies the computer even when the lookup returns a new address.
export function bonjourName() {
  if (process.platform !== "darwin") return;
  try {
    const name = execFileSync("/usr/sbin/scutil", ["--get", "LocalHostName"], {
      encoding: "utf8",
      timeout: 1000,
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
    if (/^[a-zA-Z0-9-]{1,63}$/.test(name)) return name + ".local";
  } catch {
    // An IP address is enough to pair even when Bonjour is unavailable.
  }
  return undefined;
}
