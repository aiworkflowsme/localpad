import { BUTTONS } from "../protocol/index.js";
export type ControlType =
  | "button"
  | "joystick"
  | "trigger"
  | "dpad"
  | "slider"
  | "touchpad"
  | "toggle"
  | "hold"
  | "turbo"
  | "radial"
  | "macro";
export function controlBindings(type: ControlType): string[] {
  if (type === "joystick" || type === "touchpad") return ["left", "right"];
  if (type === "trigger" || type === "slider") return ["lt", "rt"];
  if (type === "dpad" || type === "radial") return ["dpad"];
  return [...BUTTONS];
}
export interface Control {
  id: string;
  type: ControlType;
  label: string;
  binding: string;
  x: number;
  y: number;
  size: number;
  opacity: number;
  rotation: number;
  locked: boolean;
  deadZone: number;
  outer: number;
  curve: number;
  sensitivity: number;
  floating: boolean;
  haptic: number;
  triggerMode: "analog" | "digital" | "pressure";
  macro?: string[];
}
export interface Profile {
  version: 1;
  name: string;
  orientation: "landscape" | "portrait";
  controls: Control[];
  actions: Record<string, string>;
  haptic: number;
  locked: boolean;
}
export const control = (
  id: string,
  type: ControlType,
  label: string,
  binding: string,
  x: number,
  y: number,
  size = 64,
): Control => ({
  id,
  type,
  label,
  binding,
  x,
  y,
  size,
  opacity: 1,
  rotation: 0,
  locked: false,
  deadZone: 0.06,
  outer: 1,
  curve: 1,
  sensitivity: 1,
  floating: false,
  haptic: 8,
  triggerMode: "analog",
});
export function standard(name = "Standard"): Profile {
  return {
    version: 1,
    name,
    orientation: "landscape",
    haptic: 1,
    locked: false,
    actions: {
      JUMP: "A",
      STEER: "lx",
      ACCELERATE: "rt",
      BRAKE: "lt",
      CAMERA: "rx",
      RESET: "B",
      WINCH: "X",
      HANDBRAKE: "A",
      PAUSE: "Menu",
    },
    controls: [
      control("lt", "trigger", "LT", "lt", 0.09, 0.13, 80),
      control("lb", "button", "LB", "LB", 0.24, 0.13, 80),
      control("rb", "button", "RB", "RB", 0.76, 0.13, 80),
      control("rt", "trigger", "RT", "rt", 0.91, 0.13, 80),
      control("ls", "joystick", "L", "left", 0.18, 0.43, 140),
      control("dp", "dpad", "D-pad", "dpad", 0.29, 0.79, 115),
      control("rs", "joystick", "R", "right", 0.71, 0.79, 140),
      control("a", "button", "A", "A", 0.83, 0.57),
      control("b", "button", "B", "B", 0.91, 0.43),
      control("x", "button", "X", "X", 0.75, 0.43),
      control("y", "button", "Y", "Y", 0.83, 0.29),
      control("view", "button", "View", "View", 0.44, 0.46, 52),
      control("menu", "button", "Menu", "Menu", 0.56, 0.46, 52),
    ],
  };
}
export const PRESETS = [
  "Standard",
  "Racing",
  "Shooter",
  "Football",
  "Fighting",
  "Platformer",
  "Minimal",
  "One More Hill",
  "Custom",
];
export function preset(name: string) {
  const p = standard(name);
  if (name === "Minimal")
    p.controls = p.controls.filter((c) =>
      ["ls", "a", "b", "menu"].includes(c.id),
    );
  if (["Racing", "One More Hill"].includes(name)) {
    p.controls.find((c) => c.id === "a")!.label = "Brake";
    p.controls.find((c) => c.id === "b")!.label = "Reset";
    p.controls.find((c) => c.id === "x")!.label = "Winch";
  }
  if (name === "Shooter") {
    p.controls.find((c) => c.id === "rs")!.curve = 1.6;
    p.actions.JUMP = "A";
  }
  return p;
}
export function validateProfile(value: unknown): Profile {
  const p = value as Profile;
  if (
    !p ||
    p.version !== 1 ||
    typeof p.name !== "string" ||
    p.name.length > 80 ||
    !Array.isArray(p.controls) ||
    p.controls.length > 64 ||
    !["portrait", "landscape"].includes(p.orientation) ||
    typeof p.locked !== "boolean" ||
    !Number.isFinite(p.haptic) ||
    p.haptic < 0 ||
    p.haptic > 3 ||
    !p.actions ||
    typeof p.actions !== "object" ||
    Object.keys(p.actions).length > 24
  )
    throw Error("Invalid profile");
  const ids = new Set<string>();
  const bindings = [
    ...BUTTONS,
    "left",
    "right",
    "lt",
    "rt",
    "lx",
    "ly",
    "rx",
    "ry",
    "dpad",
  ];
  for (const c of p.controls) {
    if (
      !c ||
      typeof c.id !== "string" ||
      ids.has(c.id) ||
      typeof c.label !== "string" ||
      c.label.length > 40 ||
      ![
        "button",
        "joystick",
        "trigger",
        "dpad",
        "slider",
        "touchpad",
        "toggle",
        "hold",
        "turbo",
        "radial",
        "macro",
      ].includes(c.type) ||
      !controlBindings(c.type).includes(c.binding) ||
      typeof c.locked !== "boolean" ||
      typeof c.floating !== "boolean" ||
      !["analog", "digital", "pressure"].includes(c.triggerMode)
    )
      throw Error("Invalid control");
    ids.add(c.id);
    for (const [key, min, max] of [
      ["x", 0, 1],
      ["y", 0, 1],
      ["size", 32, 220],
      ["opacity", 0.1, 1],
      ["rotation", -180, 180],
      ["deadZone", 0, 0.5],
      ["outer", 0.51, 1],
      ["curve", 0.2, 4],
      ["sensitivity", 0.1, 3],
      ["haptic", 0, 100],
    ] as const) {
      if (!Number.isFinite(c[key]) || c[key] < min || c[key] > max)
        throw Error(`Invalid ${key}`);
    }
    if (
      c.macro &&
      (!Array.isArray(c.macro) ||
        c.macro.length > 8 ||
        c.macro.some((b) => !BUTTONS.includes(b as (typeof BUTTONS)[number])))
    )
      throw Error("Invalid macro");
  }
  for (const [k, v] of Object.entries(p.actions))
    if (
      k.length > 40 ||
      typeof v !== "string" ||
      !bindings
        .filter((v) => !["left", "right", "dpad"].includes(v))
        .includes(v)
    )
      throw Error("Invalid action");
  return structuredClone(p);
}
export function loadProfile(name: string) {
  try {
    const raw = localStorage.getItem("localpad.profile." + name);
    if (raw) return validateProfile(JSON.parse(raw));
  } catch {
    /* Invalid or unavailable storage falls back safely. */
  }
  return preset(name);
}
export function saveProfile(p: Profile) {
  localStorage.setItem(
    "localpad.profile." + p.name,
    JSON.stringify(validateProfile(p)),
  );
}
