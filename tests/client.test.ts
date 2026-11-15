import { test } from "node:test";
import assert from "node:assert/strict";
import { LocalPadHost } from "../src/host/index.js";
import { LocalPadClient } from "../src/client/index.js";
const waitUntil = async (fn: () => boolean) => {
  const start = Date.now();
  while (!fn()) {
    if (Date.now() - start > 4000) throw Error("Timed out");
    await new Promise((r) => setTimeout(r, 10));
  }
};
test("real browser-client state machine recovers slot after transport loss without re-pairing", async () => {
  const h = await new LocalPadHost({ port: 0, timeoutMs: 1500 }).start();
  const storage = new Map<string, string>();
  Object.assign(globalThis, {
    location: { protocol: "http:", host: `127.0.0.1:${h.options.port}` },
    document: { hidden: false },
    window: { isSecureContext: true },
    sessionStorage: {
      getItem: (k: string) => storage.get(k) ?? null,
      setItem: (k: string, v: string) => storage.set(k, v),
      removeItem: (k: string) => storage.delete(k),
    },
  });
  const c = new LocalPadClient(h.pairingToken);
  try {
    c.connect();
    await waitUntil(() => h.controllers.size === 1 && c.status === "PAIRING");
    c.join(1);
    await waitUntil(() => c.status === "CONNECTED");
    c.state.rt = 1;
    c.send();
    await waitUntil(() => h.player(1).rightTrigger === 1);
    [...h.controllers.values()][0].socket?.terminate();
    await waitUntil(() => c.quality.reconnects > 0);
    assert.equal(h.player(1).rightTrigger, 0);
    await waitUntil(() => c.status === "CONNECTED");
    assert.equal(c.playerId, 1);
    assert.equal(c.state.rt, 0);
    assert.equal(h.controllers.size, 1);
    c.state.lx = 0.8;
    c.send();
    await waitUntil(() => h.player(1).leftStickX > 0.79);
    c.reset();
    await waitUntil(() => h.player(1).leftStickX === 0);
  } finally {
    c.stop();
    await h.stop();
  }
});
