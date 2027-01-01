// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { usePairing } from "./usePairing";

const native = vi.hoisted(() => ({ post: vi.fn() }));
vi.mock("expo", () => ({ requireNativeModule: () => native }));
vi.mock("expo-camera", () => ({
  useCameraPermissions: () => [{ granted: true }],
}));
vi.mock("expo-localization", () => ({ getLocales: () => [] }));
vi.mock("react-native", () => ({ Platform: { OS: "ios" } }));

it("accepts a Wi-Fi scan once even when the camera delivers two frames, without waiting for desktop approval", async () => {
  const grant = {
    host: "studio",
    workspace: "home",
    role: "mobile",
    endpoint: "https://192.168.10.8:4781",
    lan: { fingerprint: "a".repeat(64) },
  };
  const offer = JSON.stringify({
    ...grant,
    invite: "b".repeat(43),
    name: "Studio",
    version: 1,
  });
  const session = { ...grant, token: "c".repeat(43) };
  function reply(data: unknown) {
    return { ok: true, body: JSON.stringify({ data }) };
  }
  native.post
    .mockResolvedValueOnce(reply({ code: "123456", claim: "d".repeat(43) }))
    .mockResolvedValueOnce(reply(session));
  const accept = vi.fn().mockResolvedValue(undefined);
  let pairing!: ReturnType<typeof usePairing>;
  function Scanner() {
    pairing = usePairing(accept);

    return null;
  }

  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const root = createRoot(document.createElement("div"));
  try {
    act(() => root.render(<Scanner />));
    await act(() => pairing.scan());
    await act(async () => {
      await Promise.all([pairing.connect(offer), pairing.connect(offer)]);
    });
    expect(accept).toHaveBeenCalledExactlyOnceWith(session);
    expect(native.post).toHaveBeenCalledTimes(2);
    for (const [url, pin] of native.post.mock.calls) {
      expect(url).toBe(grant.endpoint + "/v1/pair");
      expect(pin).toBe(grant.lan.fingerprint);
    }
  } finally {
    act(() => root.unmount());
    vi.unstubAllGlobals();
  }
});
