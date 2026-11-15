import { test } from "node:test";
import assert from "node:assert/strict";
import { Window } from "happy-dom";
import { TouchInput } from "../src/input/touch.js";
import { control } from "../src/profiles/index.js";
import { bit, neutral } from "../src/protocol/index.js";
test("four simultaneous pointers isolate both sticks, trigger and button; cancel clears ownership", () => {
  const w = new Window();
  let state = neutral();
  const input = new TouchInput(
    (s) => (state = s),
    () => {},
  );
  const make = (
    id: string,
    type: "joystick" | "trigger" | "button",
    binding: string,
  ) => {
    const el = w.document.createElement("div");
    el.innerHTML = '<span class="knob"></span>';
    el.setPointerCapture = () => {};
    el.getBoundingClientRect = () => ({
      x: 0,
      y: 0,
      left: 0,
      top: 0,
      right: 100,
      bottom: 100,
      width: 100,
      height: 100,
      toJSON: () => ({}),
    });
    input.bind(
      el as unknown as HTMLElement,
      control(id, type, id, binding, 0.5, 0.5),
    );
    return el;
  };
  const l = make("l", "joystick", "left"),
    r = make("r", "joystick", "right"),
    t = make("t", "trigger", "rt"),
    b = make("b", "button", "A");
  const fire = (
    el: typeof l,
    type: string,
    pointerId: number,
    x: number,
    y: number,
  ) =>
    el.dispatchEvent(
      new w.PointerEvent(type, { pointerId, clientX: x, clientY: y }),
    );
  fire(l, "pointerdown", 1, 84, 50);
  fire(r, "pointerdown", 2, 50, 16);
  fire(t, "pointerdown", 3, 50, 0);
  fire(b, "pointerdown", 4, 50, 50);
  assert.equal(state.lx, 1);
  assert.equal(state.ry, -1);
  assert.equal(state.rt, 1);
  assert.ok(state.buttons & bit("A"));
  fire(l, "pointerdown", 5, 0, 50);
  fire(l, "pointermove", 5, 0, 50);
  assert.equal(state.lx, 1);
  fire(b, "pointerup", 4, 50, 50);
  assert.equal(state.buttons, 0);
  assert.equal(state.rt, 1);
  fire(t, "pointercancel", 3, 50, 0);
  assert.equal(state.rt, 0);
  input.reset();
  assert.deepEqual(state, neutral());
  fire(l, "pointermove", 1, 84, 50);
  assert.deepEqual(state, neutral());
  input.dispose();
  w.happyDOM.abort();
});
test("two controls mapped to the same button do not release each other", () => {
  const w = new Window();
  let state = neutral();
  const input = new TouchInput(
    (s) => (state = s),
    () => {},
  );
  const els = ["a", "b"].map((id) => {
    const el = w.document.createElement("div");
    el.setPointerCapture = () => {};
    input.bind(
      el as unknown as HTMLElement,
      control(id, "button", "A", "A", 0.5, 0.5),
    );
    return el;
  });
  els.forEach((el, i) =>
    el.dispatchEvent(new w.PointerEvent("pointerdown", { pointerId: i + 1 })),
  );
  els[0].dispatchEvent(new w.PointerEvent("pointerup", { pointerId: 1 }));
  assert.equal(state.buttons, bit("A"));
  els[1].dispatchEvent(
    new w.PointerEvent("lostpointercapture", { pointerId: 2 }),
  );
  assert.equal(state.buttons, 0);
  input.dispose();
  w.happyDOM.abort();
});
