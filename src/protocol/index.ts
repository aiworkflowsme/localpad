export const VERSION = 1;
export const BUTTONS = [
  "A",
  "B",
  "X",
  "Y",
  "LB",
  "RB",
  "View",
  "Menu",
  "L3",
  "R3",
  "Up",
  "Down",
  "Left",
  "Right",
  "Home",
  "M1",
  "M2",
  "M3",
  "M4",
] as const;
export type Button = (typeof BUTTONS)[number];
export const bit = (name: string) => {
  const i = BUTTONS.indexOf(name as Button);
  return i < 0 ? 0 : 1 << i;
};
export interface State {
  buttons: number;
  lx: number;
  ly: number;
  rx: number;
  ry: number;
  lt: number;
  rt: number;
}
export interface Packet extends State {
  sequence: number;
  timestamp: number;
}
export interface Sensors {
  gyroX?: number;
  gyroY?: number;
  gyroZ?: number;
  accelerationX?: number;
  accelerationY?: number;
  accelerationZ?: number;
}
export const neutral = (): State => ({
  buttons: 0,
  lx: 0,
  ly: 0,
  rx: 0,
  ry: 0,
  lt: 0,
  rt: 0,
});
export const PACKET_BYTES = 28;
export const newer = (next: number, prev: number) => {
  const d = (next - prev) >>> 0;
  return d !== 0 && d < 0x80000000;
};
export function encode(
  s: State,
  sequence: number,
  timestamp: number,
): ArrayBuffer {
  const b = new ArrayBuffer(PACKET_BYTES),
    v = new DataView(b);
  v.setUint8(0, VERSION);
  v.setUint8(1, 1);
  v.setUint32(2, sequence, true);
  v.setFloat64(6, timestamp, true);
  v.setUint32(14, s.buttons, true);
  [s.lx, s.ly, s.rx, s.ry].forEach((n, i) =>
    v.setInt16(
      18 + i * 2,
      Math.round(Math.max(-1, Math.min(1, n)) * 32767),
      true,
    ),
  );
  v.setUint8(26, Math.round(s.lt * 255));
  v.setUint8(27, Math.round(s.rt * 255));
  return b;
}
export function decode(b: ArrayBuffer): Packet {
  if (b.byteLength !== PACKET_BYTES) throw Error("Invalid packet size");
  const v = new DataView(b);
  if (v.getUint8(0) !== VERSION || v.getUint8(1) !== 1)
    throw Error("Protocol mismatch");
  const timestamp = v.getFloat64(6, true),
    buttons = v.getUint32(14, true);
  if (!Number.isFinite(timestamp) || buttons >= 1 << BUTTONS.length)
    throw Error("Invalid packet");
  const axes = [0, 1, 2, 3].map((i) =>
    Math.max(-1, v.getInt16(18 + i * 2, true) / 32767),
  );
  return {
    sequence: v.getUint32(2, true),
    timestamp,
    buttons,
    lx: axes[0],
    ly: axes[1],
    rx: axes[2],
    ry: axes[3],
    lt: v.getUint8(26) / 255,
    rt: v.getUint8(27) / 255,
  };
}
