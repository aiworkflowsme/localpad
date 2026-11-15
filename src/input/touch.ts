import { bit, neutral, type State } from "../protocol/index.js";
import { normalize } from "./index.js";
import type { Control } from "../profiles/index.js";
/** Per-control contributions prevent releasing one mapped button from cancelling another. */
export class TouchInput {
  private values = new Map<string, Partial<State>>();
  private cleanups: (() => void)[] = [];
  private resets: (() => void)[] = [];
  constructor(
    private emit: (s: State, urgent: boolean) => void,
    private vibrate: (ms: number) => void,
  ) {}
  private set(id: string, v: Partial<State>, urgent = true) {
    this.values.set(id, v);
    const state = neutral();
    for (const value of this.values.values())
      for (const [key, n] of Object.entries(value)) {
        const k = key as keyof State;
        if (k === "buttons") state.buttons |= n;
        else if (Math.abs(n) > Math.abs(state[k])) state[k] = n;
      }
    this.emit(state, urgent);
  }
  bind(el: HTMLElement, c: Control) {
    let owner: number | undefined,
      cx = 0,
      cy = 0,
      toggled = false,
      interval: ReturnType<typeof setInterval> | undefined;
    const update = (e: PointerEvent) => {
      const rect = el.getBoundingClientRect(),
        radius = Math.min(rect.width, rect.height) * 0.34;
      const x = (e.clientX - cx) / radius,
        y = (e.clientY - cy) / radius;
      let v: Partial<State> = {};
      if (c.type === "joystick" || c.type === "touchpad") {
        const n = normalize(x, y, c.deadZone, c.outer, c.curve, c.sensitivity);
        v = c.binding === "right" ? { rx: n.x, ry: n.y } : { lx: n.x, ly: n.y };
        const knob = el.querySelector<HTMLElement>(".knob");
        if (knob)
          knob.style.transform = `translate(${Math.max(-1, Math.min(1, x)) * radius}px,${Math.max(-1, Math.min(1, y)) * radius}px)`;
      } else if (c.type === "trigger" || c.type === "slider") {
        const n =
          c.triggerMode === "digital"
            ? 1
            : c.triggerMode === "pressure"
              ? Math.max(0.1, e.pressure)
              : Math.max(
                  0,
                  Math.min(1, 1 - (e.clientY - rect.top) / rect.height),
                );
        v = { [c.binding]: n };
        el.style.setProperty("--fill", `${n * 100}%`);
      } else if (c.type === "dpad" || c.type === "radial") {
        v = {
          buttons:
            (x < -0.25 ? bit("Left") : x > 0.25 ? bit("Right") : 0) |
            (y < -0.25 ? bit("Up") : y > 0.25 ? bit("Down") : 0),
        };
      } else
        v = {
          buttons:
            c.type === "macro"
              ? (c.macro ?? [c.binding]).reduce((a, b) => a | bit(b), 0)
              : bit(c.binding),
        };
      this.set(c.id, v, false);
    };
    const release = () => {
      if (owner === undefined) return;
      owner = undefined;
      clearInterval(interval);
      el.classList.remove("active");
      const knob = el.querySelector<HTMLElement>(".knob");
      if (knob) knob.style.transform = "translate(0,0)";
      el.style.setProperty("--fill", "0%");
      if (c.type !== "toggle") this.set(c.id, {}, true);
    };
    this.resets.push(() => {
      release();
      toggled = false;
      el.classList.remove("latched");
    });
    const down = (e: PointerEvent) => {
      if (owner !== undefined) return;
      e.preventDefault();
      owner = e.pointerId;
      el.setPointerCapture(e.pointerId);
      const r = el.getBoundingClientRect();
      cx = c.floating ? e.clientX : r.left + r.width / 2;
      cy = c.floating ? e.clientY : r.top + r.height / 2;
      el.classList.add("active");
      this.vibrate(c.haptic);
      if (c.type === "toggle") {
        toggled = !toggled;
        this.set(c.id, { buttons: toggled ? bit(c.binding) : 0 });
        el.classList.toggle("latched", toggled);
      } else {
        update(e);
        this.emitCurrent();
        if (c.type === "turbo") {
          let on = true;
          interval = setInterval(() => {
            on = !on;
            this.set(c.id, { buttons: on ? bit(c.binding) : 0 });
          }, 70);
        }
      }
    };
    const move = (e: PointerEvent) => {
      if (e.pointerId === owner) update(e);
    };
    const up = (e: PointerEvent) => {
      if (e.pointerId === owner) release();
    };
    el.addEventListener("pointerdown", down);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
    el.addEventListener("lostpointercapture", up);
    this.cleanups.push(() => {
      release();
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
      el.removeEventListener("lostpointercapture", up);
    });
  }
  private emitCurrent() {
    this.set("__flush", {}, true);
  }
  reset() {
    this.resets.forEach((fn) => fn());
    this.values.clear();
    this.emit(neutral(), true);
  }
  dispose() {
    this.cleanups.forEach((fn) => fn());
    this.cleanups = [];
    this.reset();
    this.resets = [];
  }
}
