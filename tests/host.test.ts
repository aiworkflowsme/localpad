import { test } from "node:test";
import assert from "node:assert/strict";
import { WebSocket } from "ws";
import { LocalPadHost } from "../src/host/index.js";
import { encode, neutral, bit } from "../src/protocol/index.js";
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function phone(host: LocalPadHost, extra: Record<string, unknown> = {}) {
  const ws = new WebSocket(`ws://127.0.0.1:${host.options.port}/socket`);
  const messages: any[] = [];
  ws.on("message", (raw) => messages.push(JSON.parse(raw.toString())));
  await new Promise<void>((ok, fail) => {
    ws.once("open", ok);
    ws.once("error", fail);
  });
  ws.send(
    JSON.stringify({
      type: "hello",
      version: 1,
      token: host.pairingToken,
      ...extra,
    }),
  );
  async function wait(type: string) {
    for (let i = 0; i < 100; i++) {
      const index = messages.findIndex((m) => m.type === type);
      if (index >= 0) return messages.splice(index, 1)[0];
      await pause(5);
    }
    throw Error("Timed out: " + type);
  }
  return { ws, wait, send: (m: unknown) => ws.send(JSON.stringify(m)) };
}
test("four isolated players, occupied slots, stale packets, recovery, reset and haptics", async () => {
  const host = await new LocalPadHost({ port: 0, timeoutMs: 5000 }).start();
  try {
    const phones = [];
    for (let i = 1; i <= 4; i++) {
      const p = await phone(host);
      const welcome = await p.wait("welcome");
      p.send({ type: "join", playerId: i });
      await p.wait("assigned");
      phones.push({ ...p, welcome });
      p.ws.send(
        encode({ ...neutral(), lx: i / 4, rt: 1, buttons: bit("A") }, 10, 1),
      );
    }
    await pause(30);
    for (let i = 1; i <= 4; i++) {
      assert.ok(host.player(i).connected);
      assert.ok(Math.abs(host.player(i).leftStickX - i / 4) < 0.001);
    }
    phones[0].send({ type: "join", playerId: 2 });
    assert.match((await phones[0].wait("error")).message, /unavailable/);
    phones[0].ws.send(encode(neutral(), 9, 1));
    await pause(20);
    assert.equal(host.player(1).rightTrigger, 1);
    host.haptic(2, [10]);
    assert.deepEqual((await phones[1].wait("haptic")).pattern, [10]);
    const old = phones[0];
    old.ws.close();
    await pause(30);
    assert.equal(host.player(1).rightTrigger, 0);
    assert.equal(host.player(1).connected, false);
    const next = await phone(host, {
      controllerId: old.welcome.controllerId,
      resume: old.welcome.resume,
      token: undefined,
    });
    assert.equal((await next.wait("welcome")).playerId, 1);
    next.ws.send(encode({ ...neutral(), rx: 1 }, 0, 1));
    await pause(20);
    assert.equal(host.player(1).rightStick.x, 1);
    assert.equal(host.player(2).rightTrigger, 1);
    next.send({ type: "neutral" });
    await pause(20);
    assert.equal(host.player(1).rightStick.x, 0);
  } finally {
    await host.stop();
  }
});
test("authentication rejects wrong tokens and incompatible protocol", async () => {
  const h = await new LocalPadHost({ port: 0 }).start();
  try {
    for (const extra of [{ token: "wrong" }, { version: 99 }]) {
      const p = await phone(h, extra);
      assert.ok((await p.wait("error")).message);
      assert.equal(h.controllers.size, 0);
    }
    const r = await fetch(h.url + "/api/pairing");
    assert.equal(r.status, 403);
    const good = await fetch(h.url + "/api/pairing", {
      headers: { Authorization: `Bearer ${h.adminToken}` },
    });
    assert.equal(good.status, 200);
    const body = await good.json();
    assert.ok(body.qr.startsWith("data:image/png"));
    assert.ok(body.url.includes(h.pairingToken));
  } finally {
    await h.stop();
  }
});
test("watchdog neutralizes held controls; recovery lease expires", async () => {
  const h = await new LocalPadHost({
    port: 0,
    timeoutMs: 80,
    recoveryMs: 80,
  }).start();
  try {
    const p = await phone(h);
    await p.wait("welcome");
    p.send({ type: "join", playerId: 1 });
    await p.wait("assigned");
    p.ws.send(encode({ ...neutral(), rt: 1 }, 1, 1));
    await pause(30);
    assert.equal(h.player(1).rightTrigger, 1);
    await pause(330);
    assert.equal(h.player(1).rightTrigger, 0);
    assert.equal(h.controllers.size, 0);
  } finally {
    await h.stop();
  }
});
test("approval, lock, assignment and session expiry enforce server authority", async () => {
  const h = await new LocalPadHost({
    port: 0,
    approval: true,
    sessionMs: 400,
  }).start();
  try {
    const p = await phone(h);
    const welcome = await p.wait("welcome");
    assert.equal(welcome.approved, false);
    p.send({ type: "join", playerId: 1 });
    assert.match((await p.wait("error")).message, /approval/);
    const admin = await phone(h, { admin: h.adminToken });
    await admin.wait("admin");
    admin.send({ type: "approve", controllerId: welcome.controllerId });
    await p.wait("approved");
    admin.send({ type: "lock", playerId: 1, locked: true });
    await pause(15);
    p.send({ type: "join", playerId: 1 });
    assert.match((await p.wait("error")).message, /unavailable/);
    p.send({ type: "join", playerId: 2 });
    await p.wait("assigned");
    await pause(450);
    assert.equal(h.player(2).connected, false);
  } finally {
    await h.stop();
  }
});
test("session restart rejects old recovery secrets", async () => {
  const h = await new LocalPadHost({ port: 0 }).start();
  const p = await phone(h);
  const welcome = await p.wait("welcome");
  await h.stop();
  const h2 = await new LocalPadHost({ port: 0 }).start();
  try {
    const p2 = await phone(h2, {
      controllerId: welcome.controllerId,
      resume: welcome.resume,
    });
    assert.match((await p2.wait("error")).message, /Recovery expired/);
  } finally {
    await h2.stop();
  }
});
