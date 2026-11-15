import { Player } from "../input/index.js";
import { decode } from "../protocol/index.js";
/** Browser/Phaser/Three.js/Electron game adapter. Use only in the trusted host game. */
export class LocalPadGame extends EventTarget {
  private players = Array.from({ length: 4 }, () => new Player());
  private socket?: WebSocket;
  private stopped = false;
  private timer?: ReturnType<typeof setTimeout>;
  constructor(
    private url: string,
    private gameToken: string,
  ) {
    super();
  }
  player(id: number) {
    if (!Number.isInteger(id) || !this.players[id - 1])
      throw Error("Invalid player");
    return this.players[id - 1];
  }
  endFrame() {
    this.players.forEach((p) => p.endFrame());
  }
  connect() {
    this.stopped = false;
    const ws = new WebSocket(this.url);
    this.socket = ws;
    ws.binaryType = "arraybuffer";
    ws.onopen = () =>
      ws.send(
        JSON.stringify({ type: "hello", version: 1, game: this.gameToken }),
      );
    ws.onmessage = (e) => {
      if (typeof e.data === "string") {
        const m = JSON.parse(e.data);
        if (m.type === "error") {
          this.stopped = true;
          this.dispatchEvent(new CustomEvent("error", { detail: m.message }));
        }
        return;
      }
      const bytes = new Uint8Array(e.data as ArrayBuffer);
      if (bytes.length !== 30 || bytes[0] < 1 || bytes[0] > 4) return;
      const p = this.player(bytes[0]),
        wasConnected = p.connected;
      p.update(decode(bytes.buffer.slice(2)));
      p.connected = !!bytes[1];
      if (wasConnected !== p.connected)
        this.dispatchEvent(
          new CustomEvent(p.connected ? "connect" : "disconnect", {
            detail: bytes[0],
          }),
        );
    };
    ws.onclose = () => {
      this.players.forEach((p, i) => {
        const connected = p.connected;
        p.reset();
        if (connected)
          this.dispatchEvent(new CustomEvent("disconnect", { detail: i + 1 }));
      });
      if (!this.stopped) this.timer = setTimeout(() => this.connect(), 500);
    };
  }
  stop() {
    this.stopped = true;
    clearTimeout(this.timer);
    this.socket?.close();
    this.players.forEach((p) => p.reset());
  }
}
