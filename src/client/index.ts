import { neutral, encode, VERSION, type State } from "../protocol/index.js";
import { WebSocketTransport } from "../transports/index.js";
import { Quality } from "../diagnostics/index.js";
export type ConnectionState =
  | "DISCONNECTED"
  | "DISCOVERING"
  | "CONNECTING"
  | "PAIRING"
  | "CONNECTED"
  | "RECONNECTING"
  | "ERROR";
export class LocalPadClient extends EventTarget {
  state: State = neutral();
  status: ConnectionState = "DISCONNECTED";
  playerId = 0;
  quality = new Quality();
  transport?: WebSocketTransport;
  private sequence = 0;
  private retry = 0;
  private timer?: ReturnType<typeof setTimeout>;
  private heartbeat?: ReturnType<typeof setInterval>;
  private stopped = false;
  private credentials?: { controllerId: string; resume: string };
  private pending = false;
  private lastAnalog = 0;
  constructor(private token: string) {
    super();
    try {
      if (!token)
        this.credentials =
          JSON.parse(sessionStorage.getItem("localpad.resume") ?? "null") ??
          undefined;
    } catch {
      /* Storage is optional. */
    }
  }
  private notify(type: string, detail: unknown) {
    this.dispatchEvent(new CustomEvent(type, { detail }));
  }
  private transition(s: ConnectionState) {
    this.status = s;
    this.notify("status", s);
  }
  connect() {
    this.stopped = false;
    this.transition(this.retry ? "RECONNECTING" : "CONNECTING");
    const ws = new WebSocket(
      `${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/socket`,
    );
    this.transport = new WebSocketTransport(ws);
    ws.onopen = () => {
      this.transition("PAIRING");
      this.transport?.send(
        JSON.stringify({
          type: "hello",
          version: VERSION,
          token: this.token,
          ...this.credentials,
          name: navigator.userAgent.includes("iPhone") ? "iPhone" : "Phone",
          capabilities: {
            vibration: !!navigator.vibrate,
            secure: window.isSecureContext,
          },
        }),
      );
    };
    ws.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.type === "welcome") {
        this.credentials = { controllerId: m.controllerId, resume: m.resume };
        try {
          sessionStorage.setItem(
            "localpad.resume",
            JSON.stringify(this.credentials),
          );
        } catch {
          /* Private mode may block storage. */
        }
        this.retry = 0;
        this.playerId = m.playerId;
        this.transition(m.playerId ? "CONNECTED" : "PAIRING");
        this.state = neutral();
        this.sequence = 0;
        if (m.playerId) this.flush();
        this.startHeartbeat();
      }
      if (m.type === "assigned") {
        this.playerId = m.playerId;
        this.state = neutral();
        this.transition("CONNECTED");
        this.flush();
      }
      if (m.type === "pong") {
        this.quality.add(performance.now() - m.time);
        this.command({ type: "quality", rtt: this.quality.current });
      }
      if (m.type === "error") {
        this.notify("error", m.message);
        if (!this.playerId) this.transition("ERROR");
      }
      if (m.type === "haptic") this.notify("haptic", m.pattern);
      this.notify("message", m);
    };
    ws.onclose = (e) => {
      clearInterval(this.heartbeat);
      this.state = neutral();
      this.quality.disconnects++;
      if (this.stopped) return;
      if ([4002, 4003, 4004].includes(e.code)) {
        this.transition("ERROR");
        this.credentials = undefined;
        try {
          sessionStorage.removeItem("localpad.resume");
        } catch {
          /* Optional storage. */
        }
        this.notify("error", e.reason || "Scan the host QR code again.");
        return;
      }
      this.transition("RECONNECTING");
      this.quality.reconnects++;
      this.timer = setTimeout(
        () => this.connect(),
        Math.min(3000, 250 * 2 ** this.retry++) + Math.random() * 100,
      );
    };
    ws.onerror = () =>
      this.notify(
        "error",
        "Host not found. Check that both devices use the same Wi-Fi.",
      );
  }
  command(m: unknown) {
    this.transport?.send(JSON.stringify(m));
  }
  join(playerId: number) {
    this.command({ type: "join", playerId });
  }
  send(urgent = true) {
    if (urgent) {
      this.pending = false;
      this.flush();
      return;
    }
    const now = performance.now();
    if (now - this.lastAnalog >= 8) {
      this.lastAnalog = now;
      this.flush();
    } else if (!this.pending) {
      this.pending = true;
      setTimeout(() => {
        this.pending = false;
        this.lastAnalog = performance.now();
        this.flush();
      }, 8);
    }
  }
  private flush() {
    if (this.status === "CONNECTED")
      this.transport?.send(
        encode(this.state, this.sequence++ >>> 0, performance.now()),
      );
  }
  reset() {
    this.state = neutral();
    this.flush();
    this.command({ type: "neutral" });
  }
  private startHeartbeat() {
    clearInterval(this.heartbeat);
    let tick = 0;
    this.heartbeat = setInterval(() => {
      if (document.hidden) {
        this.reset();
        return;
      }
      this.flush();
      if (++tick % 5 === 0)
        this.command({ type: "ping", time: performance.now() });
    }, 100);
  }
  stop() {
    this.stopped = true;
    clearTimeout(this.timer);
    clearInterval(this.heartbeat);
    this.reset();
    this.transport?.close();
    this.transition("DISCONNECTED");
  }
}
