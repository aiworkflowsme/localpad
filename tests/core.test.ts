import { test } from "node:test";
import assert from "node:assert/strict";
import {
  neutral,
  encode,
  decode,
  newer,
  bit,
  PACKET_BYTES,
} from "../src/protocol/index.js";
import { normalize, Player, action } from "../src/input/index.js";
import { preset, validateProfile } from "../src/profiles/index.js";
test("binary packet roundtrip retains full controller state", () => {
  const s = {
    buttons: bit("A") | bit("Menu"),
    lx: -1,
    ly: 0.456,
    rx: -0.7,
    ry: 1,
    lt: 0.42,
    rt: 1,
  };
  const b = encode(s, 0xffffffff, 1234.5);
  assert.equal(b.byteLength, PACKET_BYTES);
  const p = decode(b);
  assert.equal(p.sequence, 0xffffffff);
  assert.equal(p.timestamp, 1234.5);
  assert.equal(p.buttons, s.buttons);
  for (const k of ["lx", "ly", "rx", "ry", "lt", "rt"] as const)
    assert.ok(Math.abs(p[k] - s[k]) < 0.004);
});
test("malformed packets reject length, version, timestamp and invalid mask", () => {
  assert.throws(() => decode(new ArrayBuffer(2)));
  for (const offset of [0, 6, 14]) {
    const b = encode(neutral(), 1, 1),
      v = new DataView(b);
    if (offset === 0) v.setUint8(0, 99);
    else if (offset === 6) v.setFloat64(6, NaN, true);
    else v.setUint32(14, 0xffffffff, true);
    assert.throws(() => decode(b));
  }
});
test("sequence comparison handles duplicates, reorder and uint32 wrap", () => {
  assert.ok(newer(0, 0xffffffff));
  assert.ok(!newer(4, 4));
  assert.ok(!newer(3, 4));
  assert.ok(!newer(0xffffffff, 0));
});
test("radial normalization has precise dead zone and direction preserving saturation", () => {
  assert.deepEqual(normalize(0.01, 0.02), { x: 0, y: 0 });
  assert.deepEqual(normalize(1, 0), { x: 1, y: 0 });
  const d = normalize(1, 1);
  assert.ok(Math.abs(Math.hypot(d.x, d.y) - 1) < 1e-9);
  assert.ok(normalize(0.5, 0, 0.06, 1, 2).x < normalize(0.5, 0).x);
  assert.deepEqual(normalize(NaN, 0), { x: 0, y: 0 });
});
test("short press/release survives between game frames, reset emits release", () => {
  const p = new Player();
  p.update({ ...neutral(), buttons: bit("A") });
  p.update(neutral());
  assert.ok(p.wasPressed("A"));
  assert.ok(p.wasReleased("A"));
  assert.ok(!p.isHeld("A"));
  p.endFrame();
  assert.ok(!p.wasPressed("A"));
  p.update({ ...neutral(), rt: 1, buttons: bit("B") });
  assert.equal(action(p, "rt"), 1);
  p.reset();
  assert.ok(p.wasReleased("B"));
  assert.equal(p.rightTrigger, 0);
});
test("all profiles serialize; hostile and oversized values are rejected", () => {
  for (const name of [
    "Standard",
    "Racing",
    "Shooter",
    "Football",
    "Fighting",
    "Platformer",
    "Minimal",
    "One More Hill",
  ]) {
    const p = preset(name);
    assert.deepEqual(validateProfile(JSON.parse(JSON.stringify(p))), p);
  }
  const p = preset("Standard");
  p.controls[0].x = NaN;
  assert.throws(() => validateProfile(p));
  p.controls[0].x = 0.2;
  p.controls[1].id = p.controls[0].id;
  assert.throws(() => validateProfile(p));
});
