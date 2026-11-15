import { test } from "node:test";
import assert from "node:assert/strict";
import { WebSocket } from "ws";
import { LocalPadHost } from "../src/host/index.js";
import { encode, decode, neutral } from "../src/protocol/index.js";
import { preset } from "../src/profiles/index.js";
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
test("game channel receives immediate input and neutral releases; logical mappings and recommendation work", async () => {
  const h = await new LocalPadHost({ port: 0, timeoutMs: 5000 }).start();
  h.recommendProfile(preset("Racing"));
  const connect = async () => {
    const ws = new WebSocket(`ws://127.0.0.1:${h.options.port}/socket`);
    await new Promise<void>((r) => ws.once("open", r));
    return ws;
  };
  try {
    const game = await connect(),
      frames: Uint8Array[] = [];
    game.on("message", (data, binary) => {
      if (binary) frames.push(new Uint8Array(data as Buffer));
    });
    game.send(JSON.stringify({ type: "hello", version: 1, game: h.gameToken }));
    const phone = await connect(),
      messages: any[] = [];
    phone.on("message", (data) => messages.push(JSON.parse(data.toString())));
    phone.send(
      JSON.stringify({ type: "hello", version: 1, token: h.pairingToken }),
    );
    await pause(30);
    assert.equal(messages[0].recommendedProfile.name, "Racing");
    phone.send(JSON.stringify({ type: "join", playerId: 3 }));
    phone.send(
      JSON.stringify({ type: "mapping", actions: { ACCELERATE: "rt" } }),
    );
    await pause(30);
    phone.send(encode({ ...neutral(), rt: 1, lx: -1 }, 1, 1));
    await pause(30);
    assert.equal(h.getAction(3, "ACCELERATE"), 1);
    let frame = frames.at(-1)!;
    assert.equal(frame[0], 3);
    assert.equal(frame[1], 1);
    assert.equal(
      decode(
        frame.buffer.slice(
          frame.byteOffset + 2,
          frame.byteOffset + frame.byteLength,
        ),
      ).rt,
      1,
    );
    phone.close();
    await pause(30);
    frame = frames.at(-1)!;
    assert.equal(frame[1], 0);
    assert.equal(
      decode(
        frame.buffer.slice(
          frame.byteOffset + 2,
          frame.byteOffset + frame.byteLength,
        ),
      ).rt,
      0,
    );
  } finally {
    await h.stop();
  }
});
