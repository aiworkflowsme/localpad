import { bit, neutral, type State, type Button } from "../protocol/index.js";
export function normalize(
  x: number,
  y: number,
  inner = 0.06,
  outer = 1,
  exponent = 1,
  sensitivity = 1,
) {
  const m = Math.hypot(x, y);
  if (!Number.isFinite(m) || m <= inner) return { x: 0, y: 0 };
  const n = Math.min(
    1,
    Math.pow(
      Math.max(0, Math.min(1, (m - inner) / (outer - inner))),
      exponent,
    ) * sensitivity,
  );
  return { x: (x / m) * n, y: (y / m) * n };
}
export class Player {
  state: State = neutral();
  connected = false;
  pressed = 0;
  released = 0;
  latency = 0;
  update(s: State) {
    this.pressed |= s.buttons & ~this.state.buttons;
    this.released |= this.state.buttons & ~s.buttons;
    this.state = { ...s };
  }
  reset() {
    this.update(neutral());
    this.connected = false;
  }
  isHeld(b: Button) {
    return !!(this.state.buttons & bit(b));
  }
  wasPressed(b: Button) {
    return !!(this.pressed & bit(b));
  }
  wasReleased(b: Button) {
    return !!(this.released & bit(b));
  }
  endFrame() {
    this.pressed = 0;
    this.released = 0;
  }
  get leftStick() {
    return { x: this.state.lx, y: this.state.ly };
  }
  get rightStick() {
    return { x: this.state.rx, y: this.state.ry };
  }
  get leftTrigger() {
    return this.state.lt;
  }
  get rightTrigger() {
    return this.state.rt;
  }
  get leftStickX() {
    return this.state.lx;
  }
  get leftStickY() {
    return this.state.ly;
  }
}
export type ActionBinding = keyof State | Button;
export function action(player: Player, binding: ActionBinding): number {
  return binding in player.state
    ? player.state[binding as keyof State]
    : Number(player.isHeld(binding as Button));
}
