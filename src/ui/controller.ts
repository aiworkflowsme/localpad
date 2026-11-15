import { LocalPadClient } from "../client/index.js";
import { TouchInput } from "../input/touch.js";
import {
  loadProfile,
  saveProfile,
  preset,
  PRESETS,
  validateProfile,
  type Control,
} from "../profiles/index.js";
import { element, button, select } from "./dom.js";
import { editor, exportProfile, importProfile } from "./editor.js";
import { glyph } from "./icons.js";
export function controller(root: HTMLElement) {
  const token = new URLSearchParams(location.hash.slice(1)).get("token") ?? "";
  history.replaceState(null, "", location.pathname);
  let savedName = "Standard";
  try {
    savedName = localStorage.getItem("localpad.selected") ?? savedName;
  } catch {
    /* Optional persistence. */
  }
  let profile = loadProfile(savedName),
    editing = false,
    testing = false,
    selected: string | undefined;
  const client = new LocalPadClient(token);
  let input: TouchInput;
  const header = element("header"),
    brand = element("strong", "brand", "LOCALPAD"),
    status = element("span", "status", "Connecting…"),
    toolbar = element("div", "toolbar"),
    surface = element("main", "surface"),
    footer = element("footer"),
    notice = element("div", "notice"),
    join = element("section", "join"),
    test = element("pre", "test");
  let panel: HTMLElement | undefined;
  const vibrate = (ms: number) => {
    if (profile.haptic > 0)
      navigator.vibrate?.(Math.round(ms * profile.haptic));
  };
  const persist = () => {
    client.command({ type: "mapping", actions: profile.actions });
    try {
      saveProfile(profile);
      localStorage.setItem("localpad.selected", profile.name);
    } catch {
      notice.textContent = "Settings could not be saved on this device.";
    }
  };
  const render = () => {
    input?.dispose();
    client.reset();
    surface.replaceChildren();
    surface.classList.toggle("editing", editing);
    input = new TouchInput((s, urgent) => {
      client.state = s;
      client.send(urgent);
    }, vibrate);
    for (const c of profile.controls) {
      const el = element("div", `control ${c.type}`);
      el.setAttribute("aria-label", c.label);
      el.setAttribute("role", "button");
      el.dataset.id = c.id;
      el.style.left = `${c.x * 100}%`;
      el.style.top = `${c.y * 100}%`;
      el.style.setProperty("--size", String(c.size));
      el.style.opacity = String(c.opacity);
      el.style.rotate = c.rotation + "deg";
      if (c.type === "joystick" || c.type === "touchpad") {
        el.append(
          element("span", "knob"),
          element("span", "stick-label", c.label),
        );
      } else if (c.type === "dpad" || c.type === "radial") {
        el.append(glyph("dpad"));
      } else if (c.label === "View" || c.label === "Menu") {
        el.append(glyph(c.label), element("span", "center-label", c.label));
      } else el.append(element("span", "", c.label));
      surface.append(el);
      if (editing) {
        el.classList.toggle("selected", c.id === selected);
        editDrag(el, c);
      } else input.bind(el, c);
    }
    panel?.remove();
    if (editing) {
      panel = editor(
        profile,
        profile.controls.find((c) => c.id === selected),
        () => {
          persist();
          render();
        },
        () => {
          editing = false;
          persist();
          render();
        },
      );
      root.append(panel);
    }
    footer.replaceChildren(
      select(
        PRESETS.includes(profile.name) ? PRESETS : [...PRESETS, profile.name],
        profile.name,
        (v) => {
          profile = loadProfile(v);
          persist();
          render();
        },
      ),
      button(testing ? "Hide test" : "Controller test", () => {
        testing = !testing;
        test.hidden = !testing;
      }),
      button("Export", () => exportProfile(profile)),
      button("Import", () =>
        importProfile(
          (p) => {
            profile = p;
            persist();
            render();
          },
          (m) => (notice.textContent = m),
        ),
      ),
      button("Reset profile", () => {
        if (confirm("Reset this profile?")) {
          profile = preset(profile.name);
          persist();
          render();
        }
      }),
      select(
        ["Haptics off", "Haptics low", "Haptics medium", "Haptics high"],
        ["Haptics off", "Haptics low", "Haptics medium", "Haptics high"][
          Math.min(3, profile.haptic)
        ],
        (v) => {
          profile.haptic = [
            "Haptics off",
            "Haptics low",
            "Haptics medium",
            "Haptics high",
          ].indexOf(v);
          persist();
        },
      ),
    );
  };
  function editDrag(el: HTMLElement, c: Control) {
    let pointer: number | undefined;
    el.onpointerdown = (e) => {
      selected = c.id;
      pointer = e.pointerId;
      el.setPointerCapture(pointer);
      surface
        .querySelectorAll(".selected")
        .forEach((n) => n.classList.remove("selected"));
      el.classList.add("selected");
    };
    el.onpointermove = (e) => {
      if (pointer !== e.pointerId || c.locked || profile.locked) return;
      const r = surface.getBoundingClientRect();
      c.x = Math.max(
        0.04,
        Math.min(
          0.96,
          Math.round(((e.clientX - r.left) / r.width) * 100) / 100,
        ),
      );
      c.y = Math.max(
        0.07,
        Math.min(
          0.93,
          Math.round(((e.clientY - r.top) / r.height) * 100) / 100,
        ),
      );
      el.style.left = c.x * 100 + "%";
      el.style.top = c.y * 100 + "%";
    };
    el.onpointerup = () => {
      pointer = undefined;
      persist();
      render();
    };
    el.onpointercancel = () => {
      pointer = undefined;
      render();
    };
  }
  toolbar.append(
    button("Edit controls", () => {
      editing = !editing;
      render();
    }),
    button("Fullscreen", () => {
      void document.documentElement
        .requestFullscreen?.()
        .catch(
          () =>
            (notice.textContent =
              "Fullscreen is unavailable. Use Add to Home Screen where supported."),
        );
    }),
    button("Players", () => {
      client.reset();
      join.hidden = false;
    }),
  );
  header.append(brand, status, toolbar);
  root.append(header, notice, join, surface, footer, test);
  test.hidden = true;
  client.addEventListener("status", () => {
    status.textContent =
      client.status === "CONNECTED"
        ? `P${client.playerId} · Connected`
        : client.status.toLowerCase().replaceAll("_", " ");
    surface.classList.toggle("disabled", client.status !== "CONNECTED");
    if (client.status === "RECONNECTING") input.reset();
  });
  client.addEventListener(
    "error",
    (e) => (notice.textContent = (e as CustomEvent).detail),
  );
  client.addEventListener("haptic", (e) => {
    if (profile.haptic) navigator.vibrate?.((e as CustomEvent).detail);
  });
  client.addEventListener("message", (event) => {
    const m = (event as CustomEvent).detail;
    if (m.type === "welcome") {
      client.command({ type: "mapping", actions: profile.actions });
      if (m.recommendedProfile) {
        try {
          const suggested = validateProfile(m.recommendedProfile);
          const proposal = element("section", "recommendation");
          proposal.append(
            element("p", "", `${m.gameName} recommends ${suggested.name}.`),
            button("Use layout", () => {
              profile = suggested;
              persist();
              render();
              proposal.remove();
            }),
            button("Keep my layout", () => proposal.remove()),
          );
          root.append(proposal);
        } catch {
          /* Ignore an incompatible recommendation. */
        }
      }
      notice.textContent = m.approved
        ? (innerHeight > innerWidth ? "Rotate your phone for the best controller experience." : '')
        : "Waiting for host approval";
      join.hidden = !!m.playerId;
      join.dataset.game = m.gameName;
    }
    if (m.slots) {
      join.replaceChildren(
        element("h1", "", "Choose your player"),
        element("p", "", join.dataset.game ?? "LocalPad"),
      );
      for (const slot of m.slots) {
        const b = button(
          `${slot.name} · ${slot.locked ? "Locked" : slot.occupied ? "Connected" : "Join"}`,
          () => client.join(slot.playerId),
          "player-choice",
        );
        b.disabled = slot.locked || slot.occupied;
        join.append(b);
      }
    }
    if (m.type === "assigned") {
      join.hidden = true;
      notice.textContent = "";
      void wake();
    }
    if (m.type === "approved")
      notice.textContent = "Host approved. Choose a player.";
  });
  let wakeLock: WakeLockSentinel | undefined;
  async function wake() {
    try {
      wakeLock = await navigator.wakeLock?.request("screen");
    } catch {
      /* Secure context and platform dependent. */
    }
  }
  document.addEventListener("visibilitychange", () => {
    input.reset();
    client.reset();
    if (document.hidden) void wakeLock?.release();
    else void wake();
  });
  window.addEventListener("blur", () => {
    input.reset();
    client.reset();
  });
  window.addEventListener("pagehide", () => client.stop());
  surface.oncontextmenu = (e) => e.preventDefault();
  render();
  client.connect();
  setInterval(() => {
    if (client.status === "CONNECTED")
      status.textContent = `P${client.playerId} · ${client.quality.samples.length ? client.quality.current.toFixed(1) + " ms RTT" : "Connected"}`;
    if (testing)
      test.textContent = JSON.stringify(
        {
          state: client.state,
          rtt: client.quality.current,
          average: client.quality.average,
          jitter: client.quality.jitter,
          reconnects: client.quality.reconnects,
        },
        null,
        2,
      );
  }, 200);
}
