import { mkdtempSync, rmSync } from "node:fs";
import { request, type RequestOptions } from "node:https";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { WebSocket } from "ws";
import { expect, it, onTestFinished } from "vitest";
import {
  OfficeClient,
  beginPairing,
  readInvitation,
  type PinnedTransport,
} from "../client";
import { OfficeServer } from "./index";
import { localRoute } from "./lan";

it("pairs a phone once over pinned TLS, preserves identity across IP changes and closes its stream on revocation", async () => {
  const root = mkdtempSync(join(tmpdir(), "office-wifi-"));
  const route = localRoute(root, "192.168.1.3", "office.local");
  // Exercise the real TLS listener without advertising a test office on the LAN.
  const server = new OfficeServer(
    root,
    { ...route, address: "127.0.0.1" },
    (device) => device.role,
  );
  onTestFinished(() => {
    server.close();
    rmSync(root, { recursive: true, force: true });
  });
  const port = await server.listen(0);
  const streams: { url: string; ws: WebSocket }[] = [];
  const calls: string[] = [];
  const pinned: PinnedTransport = (fingerprint) => {
    const options: RequestOptions = {
      ca: route.tls.cert,
      checkServerIdentity: (_: string, cert: { fingerprint256: string }) =>
        cert.fingerprint256.replaceAll(":", "").toLowerCase() === fingerprint
          ? undefined
          : new Error("Wrong certificate"),
    };
    return {
      post(url, body, token) {
        if (token) calls.push(url);
        return new Promise((resolve, reject) => {
          const req = request(
            {
              ...options,
              host: "127.0.0.1",
              port,
              path: new URL(url).pathname,
              method: "POST",
              agent: false,
              headers: {
                "content-type": "application/json",
                ...(token && { authorization: "Bearer " + token }),
              },
            },
            (response) => {
              let text = "";
              response.setEncoding("utf8").on("data", (chunk: string) => {
                text += chunk;
              });
              response.on("end", () =>
                resolve({
                  ok: response.statusCode === 200,
                  data: JSON.parse(text) as unknown,
                }),
              );
            },
          );
          req.on("error", reject);
          req.end(body);
        });
      },
      events(url, token, message, closed) {
        const ws = new WebSocket(
          "wss://127.0.0.1:" + port + new URL(url).pathname,
          options,
        );
        ws.on("open", () => ws.send(token));
        streams.push({ url, ws });
        ws.on("message", (data) => {
          if (Buffer.isBuffer(data)) message(data.toString("utf8"));
        });
        ws.on("close", closed);
        return () => ws.close();
      },
    };
  };
  await expect(server.invite("home", "Office", "desktop")).rejects.toThrow(
    "denied",
  );
  const text = await server.invite("home", "Office", "mobile");
  const invite = readInvitation(text, "mobile");
  expect(invite.lan).toEqual(route.lan);
  expect(text).not.toContain("PRIVATE KEY");
  await expect(beginPairing(invite, "Test")).rejects.toThrow("incompatible");
  await expect(
    beginPairing(
      { ...invite, lan: { fingerprint: "0".repeat(64) } },
      "Test",
      pinned,
    ),
  ).rejects.toThrow("offline");
  const pending = await beginPairing(invite, "Phone", pinned);
  const grant = await pending.poll();
  if (!grant) throw new Error("Unexpected approval step");
  await expect(beginPairing(invite, "Replay", pinned)).rejects.toThrow(
    "expired",
  );
  expect(server.devices.current).toBeUndefined();
  expect(localRoute(root, "10.0.0.7").lan.fingerprint).toBe(
    grant.lan?.fingerprint,
  );
  const phone = new OfficeClient(grant, pinned);
  expect(await phone.call("who")).toBe("mobile");
  await expect(phone.call("who", [], "other")).rejects.toThrow("denied");
  const states: string[] = [];
  const stop = phone.subscribe(
    () => {},
    (state) => states.push(state),
  );
  onTestFinished(stop);
  await expect.poll(() => states.at(-1)).toBe("online");

  // Simulate losing the original address. Only reconnect the stream, and
  // use the verified Bonjour route for the next command without replaying old ones.
  streams.at(0)?.ws.terminate();
  await expect.poll(() => streams.length, { timeout: 3000 }).toBe(2);
  await expect.poll(() => states.at(-1)).toBe("online");
  expect(streams.at(1)?.url).toBe("wss://office.local:4781/v1/events");
  expect(calls).toHaveLength(2);
  expect(await phone.call("who")).toBe("mobile");
  expect(calls.at(-1)).toBe("https://office.local:4781/v1/call");

  server.revoke(server.devices.authenticate(grant.token).id);
  await expect.poll(() => states.at(-1)).toBe("denied");
  await expect(phone.call("who")).rejects.toThrow("denied");
});
