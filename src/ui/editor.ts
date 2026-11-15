import {
  control,
  controlBindings,
  validateProfile,
  type Profile,
  type Control,
  type ControlType,
} from "../profiles/index.js";
import { BUTTONS } from "../protocol/index.js";
import { element, button, field, select } from "./dom.js";
export function editor(
  profile: Profile,
  selected: Control | undefined,
  changed: () => void,
  close: () => void,
) {
  const panel = element("aside", "editor");
  panel.append(
    element("h2", "", "Edit controls"),
    button("Done", close, "primary"),
  );
  const name = element("input");
  name.value = profile.name;
  name.maxLength = 80;
  name.oninput = () => {
    profile.name = name.value.trim() || "Custom";
  };
  panel.append(
    field("Profile name", name),
    field(
      "Orientation",
      select(["landscape", "portrait"], profile.orientation, (v) => {
        profile.orientation = v as Profile["orientation"];
        changed();
      }),
    ),
    button("Mirror for left hand", () => {
      if (!profile.locked)
        profile.controls.forEach((c) => {
          if (!c.locked) c.x = 1 - c.x;
        });
      changed();
    }),
    button("Reset all layouts", () => {
      if (
        confirm(
          "Delete all saved LocalPad layouts and settings on this device?",
        )
      ) {
        for (const key of Object.keys(localStorage))
          if (
            key.startsWith("localpad.profile.") ||
            key === "localpad.selected"
          )
            localStorage.removeItem(key);
        location.reload();
      }
    }),
  );
  panel.append(
    field(
      "Add control",
      select(
        [
          "Choose…",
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
        ],
        "Choose…",
        (v) => {
          if (v === "Choose…") return;
          if (profile.controls.length >= 64) return;
          profile.controls.push(
            control(
              "c" + Date.now(),
              v as ControlType,
              "New",
              v === "joystick" || v === "touchpad"
                ? "left"
                : v === "trigger" || v === "slider"
                  ? "rt"
                  : v === "dpad" || v === "radial"
                    ? "dpad"
                    : "A",
              0.5,
              0.6,
            ),
          );
          changed();
        },
      ),
    ),
  );
  panel.append(
    button(profile.locked ? "Unlock layout" : "Lock layout", () => {
      profile.locked = !profile.locked;
      changed();
    }),
  );
  if (!selected) {
    panel.append(
      element(
        "p",
        "",
        "Select a control to change it. Drag unlocked controls on the grid.",
      ),
    );
    return panel;
  }
  const c = selected;
  panel.append(element("h3", "", c.label));
  const text = (name: string, value: string, update: (v: string) => void) => {
    const i = element("input");
    i.value = value;
    i.maxLength = 40;
    i.oninput = () => update(i.value);
    i.onchange = () => {
      update(i.value);
      changed();
    };
    panel.append(field(name, i));
  };
  text("Label / icon", c.label, (v) => (c.label = v));
  panel.append(
    field(
      "Input assignment",
      select(controlBindings(c.type), c.binding, (v) => {
        c.binding = v;
        changed();
      }),
    ),
  );
  for (const [key, label, min, max, step] of [
    ["x", "Horizontal position", 0, 1, 0.01],
    ["y", "Vertical position", 0, 1, 0.01],
    ["size", "Size", 32, 220, 1],
    ["opacity", "Opacity", 0.1, 1, 0.05],
    ["rotation", "Rotation", -180, 180, 5],
    ["deadZone", "Inner dead zone", 0, 0.5, 0.01],
    ["outer", "Outer range", 0.51, 1, 0.01],
    ["curve", "Response exponent", 0.2, 4, 0.1],
    ["sensitivity", "Sensitivity", 0.1, 3, 0.1],
    ["haptic", "Haptic pulse (ms)", 0, 100, 1],
  ] as const) {
    const i = element("input");
    i.type = "range";
    i.min = String(min);
    i.max = String(max);
    i.step = String(step);
    i.value = String(c[key]);
    i.onchange = () => {
      c[key] = Number(i.value);
      changed();
    };
    panel.append(field(`${label}: ${c[key]}`, i));
  }
  panel.append(
    field(
      "Response curve",
      select(
        ["Custom", "Linear", "Soft", "Precision", "Aggressive"],
        "Custom",
        (v) => {
          c.curve =
            (
              {
                Linear: 1,
                Soft: 1.4,
                Precision: 2,
                Aggressive: 0.65,
              } as Record<string, number>
            )[v] ?? c.curve;
          changed();
        },
      ),
    ),
    field(
      "Trigger mode",
      select(["analog", "digital", "pressure"], c.triggerMode, (v) => {
        c.triggerMode = v as Control["triggerMode"];
        changed();
      }),
    ),
    button(c.floating ? "Use fixed stick" : "Use floating stick", () => {
      c.floating = !c.floating;
      changed();
    }),
    button(c.locked ? "Unlock control" : "Lock control", () => {
      c.locked = !c.locked;
      changed();
    }),
  );
  if (c.type === "macro")
    text(
      "Macro buttons (comma separated)",
      (c.macro ?? ["A"]).join(","),
      (v) => {
        c.macro = v
          .split(",")
          .map((s) => s.trim())
          .filter((s) => BUTTONS.includes(s as (typeof BUTTONS)[number]))
          .slice(0, 8);
      },
    );
  panel.append(
    button("Duplicate", () => {
      if (profile.controls.length < 64)
        profile.controls.push({
          ...c,
          id: "c" + Date.now(),
          x: Math.min(0.95, c.x + 0.05),
        });
      changed();
    }),
    button("Delete", () => {
      profile.controls = profile.controls.filter((x) => x !== c);
      changed();
    }),
    button("Reset control", () => {
      if (confirm("Reset this control’s size and response?"))
        Object.assign(c, {
          size: 64,
          opacity: 1,
          rotation: 0,
          deadZone: 0.06,
          outer: 1,
          curve: 1,
          sensitivity: 1,
        });
      changed();
    }),
  );
  panel.append(element("h3", "", "Game actions"));
  for (const [name, binding] of Object.entries(profile.actions))
    panel.append(
      field(
        name,
        select(
          [...BUTTONS, "lx", "ly", "rx", "ry", "lt", "rt"],
          binding,
          (v) => {
            profile.actions[name] = v;
            changed();
          },
        ),
      ),
    );
  return panel;
}
export function exportProfile(p: Profile) {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(p, null, 2)], { type: "application/json" }),
  );
  const a = element("a");
  a.href = url;
  a.download = `localpad-${p.name.toLowerCase()}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function importProfile(
  done: (p: Profile) => void,
  error: (message: string) => void,
) {
  const i = element("input");
  i.type = "file";
  i.accept = ".json";
  i.onchange = async () => {
    try {
      const f = i.files?.[0];
      if (!f) return;
      if (f.size > 100000) throw Error("Profile is too large");
      done(validateProfile(JSON.parse(await f.text())));
    } catch (e) {
      error(e instanceof Error ? e.message : "Invalid profile");
    }
  };
  i.click();
}
