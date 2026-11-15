import { element, button } from "./dom.js";
import { neutral, type State } from "../protocol/index.js";
import { LocalPadGame } from "../client/game.js";
export function host(root: HTMLElement) {
  let liveGame: LocalPadGame | undefined;
  const admin =
    new URLSearchParams(location.hash.slice(1)).get("admin") ??
    sessionStorage.getItem("localpad.admin") ??
    "";
  if (admin) sessionStorage.setItem("localpad.admin", admin);
  history.replaceState(null, "", location.pathname);
  const header = element("header"),
    main = element("main", "host-main"),
    pair = element("section", "pair"),
    list = element("section", "players"),
    diagnostics = element("pre", "diagnostics"),
    message = element("p");
  header.append(
    element("strong", "brand", "LOCALPAD"),
    element("span", "muted", "Your room. Your game."),
  );
  root.append(header, main);
  main.append(
    element("h1", "", "Bring everyone into the game."),
    element(
      "p",
      "lead",
      "Four phones. One local connection. Scan, choose a player, and play.",
    ),
  );
  const columns = element("div", "host-columns");
  main.append(columns);
  columns.append(pair, list);
  pair.append(element("h2", "", "Scan to connect"), message);
  let socket: WebSocket;
  const command = (m: unknown) => {
    if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(m));
  };
  const pairing = async () => {
    try {
      const response = await fetch("/api/pairing", {
        headers: { Authorization: `Bearer ${admin}` },
      });
      if (!response.ok)
        throw Error("Open the private host link printed when LocalPad starts.");
      const data = await response.json();
      if (!liveGame) {
        liveGame = new LocalPadGame(
          `${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/socket`,
          data.gameToken,
        );
        liveGame.connect();
        window.addEventListener("pagehide", () => liveGame?.stop());
      }
      pair.replaceChildren(element("h2", "", "Scan to connect"));
      const img = element("img", "qr");
      img.src = data.qr;
      img.alt = "Scan with your phone camera to connect";
      const link = element("a", "local-link", data.url.split("/controller")[0]);
      link.href = data.url;
      link.target = "_blank";
      link.rel = "noreferrer";
      pair.append(
        img,
        element("p", "", "Use the same Wi-Fi as this computer."),
        link,
        button("Refresh QR", () => void pairing()),
        button("Open controller on this device", () =>
          window.open(data.url, "_blank"),
        ),
      );
    } catch (e) {
      message.textContent = (e as Error).message;
    }
  };
  void pairing();
  let current: any;
  let showDiagnostics = false;
  main.append(
    button("Diagnostics", () => {
      showDiagnostics = !showDiagnostics;
      diagnostics.hidden = !showDiagnostics;
    }),
    diagnostics,
  );
  diagnostics.hidden = true;
  const game = element("section", "playground");
  game.append(
    element("h2", "", "Controller playground"),
    element(
      "p",
      "muted",
      "Move either stick, use the triggers, and press buttons. Each lane belongs to one player.",
    ),
  );
  const lanes = element("div", "lanes");
  game.append(lanes);
  const cars = Array.from({ length: 4 }, (_, i) => {
    const lane = element("div", "lane"),
      car = element("div", "car", `P${i + 1}`);
    lane.append(car);
    lanes.append(lane);
    return car;
  });
  main.append(game);
  function render() {
    list.replaceChildren(element("h2", "", "Connected controllers"));
    for (const slot of current.slots) {
      const c = current.controllers?.find(
        (c: any) => c.playerId === slot.playerId,
      );
      const row = element("article", "player-row");
      const badge = element("span", "player-number", `P${slot.playerId}`),
        body = element("div");
      body.append(
        element("h3", "", c?.name ?? slot.name),
        element(
          "span",
          c?.connected ? "connected" : "muted",
          c?.connected
            ? `Connected · ${c.quality.rtt.toFixed(1)} ms RTT`
            : slot.occupied
              ? "Reconnecting…"
              : "Ready to join",
        ),
      );
      row.append(badge, body);
      const actions = element("div", "row-actions");
      actions.append(
        button(slot.locked ? "Unlock" : "Lock", () =>
          command({
            type: "lock",
            playerId: slot.playerId,
            locked: !slot.locked,
          }),
        ),
        button("Rename", () => {
          const name = prompt("Player name", slot.name);
          if (name) command({ type: "rename", playerId: slot.playerId, name });
        }),
      );
      if (c)
        actions.append(
          button("Vibrate", () =>
            command({ type: "haptic", playerId: slot.playerId }),
          ),
          button("Remove", () =>
            command({ type: "remove", controllerId: c.id }),
          ),
          button("Move / swap", () => {
            const to = Number(
              prompt("Move to player (1–4)", String(slot.playerId)),
            );
            if (to >= 1 && to <= 4)
              command({ type: "swap", a: slot.playerId, b: to });
          }),
        );
      row.append(actions);
      list.append(row);
    }
    for (const c of current.controllers ?? [])
      if (!c.approved)
        list.append(
          button(`Approve ${c.name}`, () =>
            command({ type: "approve", controllerId: c.id }),
          ),
        );
  }
  let lastStructure = "";
  function connect() {
    socket = new WebSocket(
      `${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/socket`,
    );
    socket.onopen = () => command({ type: "hello", version: 1, admin });
    socket.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.type === "error") {
        message.textContent = m.message;
        return;
      }
      if (m.type !== "snapshot") return;
      current = m;
      const signature = JSON.stringify([
        m.slots,
        m.controllers.map((c: any) => [
          c.id,
          c.connected,
          c.playerId,
          c.approved,
          c.name,
          Math.round(c.quality.rtt / 5),
        ]),
      ]);
      if (signature !== lastStructure) {
        render();
        lastStructure = signature;
      }
      diagnostics.textContent = JSON.stringify(m.controllers, null, 2);
    };
    socket.onclose = () => {
      list.replaceChildren(
        element(
          "p",
          "",
          "Host disconnected. Reload after restarting the host.",
        ),
      );
    };
  }
  connect();
  const positions = Array.from({ length: 4 }, () => ({ x: 50, y: 50 }));
  let last = performance.now();
  function frame(now: number) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    cars.forEach((car, i) => {
      const s: State = liveGame?.player(i + 1).state ?? neutral();
      const p = positions[i];
      p.x = Math.max(4, Math.min(94, p.x + (s.lx + s.rt - s.lt) * dt * 45));
      p.y = Math.max(15, Math.min(75, p.y + s.ly * dt * 45));
      car.style.left = p.x + "%";
      car.style.top = p.y + "%";
      car.style.rotate = s.rx * 30 + "deg";
      car.classList.toggle("active", s.buttons !== 0);
    });
    liveGame?.endFrame();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}
