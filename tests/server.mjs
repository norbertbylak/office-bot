// Exercise the distributed Node bundle, including ws's optional native dependencies.
import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execPath } from "node:process";
import { test } from "node:test";
/* global WebSocket, fetch, AbortSignal */

test(
  "the built server pairs, streams, resumes after restart and revokes an open socket",
  { timeout: 30000 },
  async (t) => {
    const root = await mkdtemp(join(tmpdir(), "office-bundle-"));
    const args = ["out/server/index.cjs", "--data", root, "--probe"];
    const host = "127.0.0.1";
    const socket = createServer().listen(0, host);
    await once(socket, "listening");
    const port = socket.address().port;
    const origin = "http://" + host + ":" + port;
    socket.close();
    await once(socket, "close");
    let child;
    async function stop() {
      if (child && child.exitCode === null && !child.signalCode) {
        const ended = once(child, "exit");
        child.kill();
        await ended;
      }
    }
    t.after(async () => {
      await stop();
      await rm(root, { recursive: true, force: true });
    });
    async function start() {
      child = spawn(
        execPath,
        [...args, "--port", String(port), "--origin", origin],
        { stdio: ["ignore", "pipe", "inherit"] },
      );
      const result = await Promise.race([
        once(child.stdout, "data"),
        once(child, "exit"),
      ]);
      assert.match(String(result[0]), /listening/);
    }
    const control = (...words) =>
      execFileSync(execPath, [...args, ...words], {
        encoding: "utf8",
        timeout: 5000,
      }).trim();
    async function post(payload, token) {
      return fetch(origin + (token ? "/v1/call" : "/v1/pair"), {
        method: "POST",
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          ...(token && { Authorization: "Bearer " + token }),
        },
        body: JSON.stringify({ version: 1, payload }),
        signal: AbortSignal.timeout(3000),
      });
    }
    await start();
    const offer = JSON.parse(control("invite", "mobile").split("\n").at(-1));
    const { data: pending } = await (
      await post({
        type: "join",
        host: offer.host,
        invite: offer.invite,
        device: "Test",
      })
    ).json();
    assert.equal(control("approve", pending.code), "Approved");
    const { data: grant } = await (
      await post({ type: "claim", claim: pending.claim })
    ).json();
    const summary = () =>
      post({ workspace: "home", name: "summary", args: [] }, grant.token);
    assert.equal((await summary()).status, 200);
    await stop();
    await start();
    assert.equal((await summary()).status, 200);
    const ws = new WebSocket("ws://" + host + ":" + port + "/v1/events");
    t.after(() => ws.close());
    const signal = AbortSignal.timeout(6000);
    await once(ws, "open", { signal });
    ws.send(grant.token);
    const [message] = await once(ws, "message", { signal });
    assert.equal(message.data, "ready");
    const [event] = await once(ws, "message", { signal });
    assert.deepEqual(JSON.parse(event.data), {
      workspace: "home",
      topics: ["probe"],
    });
    const [device] = JSON.parse(control("devices"));
    const closed = once(ws, "close", { signal });
    control("revoke", device.id);
    assert.equal((await closed)[0].code, 4003);
    assert.equal((await summary()).status, 403);
  },
);
