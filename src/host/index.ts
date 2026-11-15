import { EventEmitter } from "node:events";
import { randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { createServer, type IncomingMessage } from "node:http";
import { createServer as createSecureServer } from "node:https";
import { readFile } from "node:fs/promises";
import { resolve, extname } from "node:path";
import { WebSocketServer, WebSocket } from "ws";
import QRCode from "qrcode";
import { decode, encode, newer, VERSION } from "../protocol/index.js";
import { Player, action, type ActionBinding } from "../input/index.js";
import { BUTTONS } from "../protocol/index.js";
import { validateProfile, type Profile } from "../profiles/index.js";
import { Quality } from "../diagnostics/index.js";
const secret = () => randomBytes(32).toString("base64url");
const equal = (a: unknown, b: string) =>
  typeof a === "string" &&
  Buffer.byteLength(a) === Buffer.byteLength(b) &&
  timingSafeEqual(Buffer.from(a), Buffer.from(b));
export interface HostOptions {
  address?: string;
  port?: number;
  players?: number;
  gameName?: string;
  webRoot?: string;
  timeoutMs?: number;
  recoveryMs?: number;
  sessionMs?: number;
  pairingMs?: number;
  approval?: boolean;
  debug?: boolean;
  tlsCert?: string;
  tlsKey?: string;
}
interface Controller {
  id: string;
  resume: string;
  name: string;
  slot: number;
  socket?: WebSocket;
  last: number;
  sequence?: number;
  expires: number;
  quality: Quality;
  approved: boolean;
}
export class LocalPadHost extends EventEmitter {
  private mappings = new Map<string, Record<string, ActionBinding>>();
  private recommendation?: Profile;
  /** Recommend a profile without overwriting a phone's saved settings. */
  recommendProfile(profile: Profile) {
    this.recommendation = validateProfile(profile);
  }
  getAction(playerId: number, name: string): number {
    const c = [...this.controllers.values()].find((c) => c.slot === playerId);
    const binding = c ? this.mappings.get(c.id)?.[name] : undefined;
    return binding ? action(this.player(playerId), binding) : 0;
  }
  readonly sessionId = randomUUID();
  pairingToken = secret();
  readonly adminToken = secret();
  readonly gameToken = secret();
  private games = new Set<WebSocket>();
  private gameSequence = 0;
  private publish(playerId: number) {
    const p = this.player(playerId);
    const frame = new Uint8Array(30);
    frame[0] = playerId;
    frame[1] = Number(p.connected);
    frame.set(
      new Uint8Array(
        encode(p.state, this.gameSequence++ >>> 0, performance.now()),
      ),
      2,
    );
    for (const game of this.games)
      if (game.readyState === WebSocket.OPEN) {
        if (game.bufferedAmount > 65536)
          game.close(4005, "Game receiver too slow");
        else game.send(frame);
      }
  }
  readonly players: Player[];
  readonly controllers = new Map<string, Controller>();
  readonly locked = new Set<number>();
  readonly names = new Map<number, string>();
  readonly options: Required<HostOptions>;
  readonly server;
  readonly sockets;
  private timer?: ReturnType<typeof setInterval>;
  private expires = 0;
  private pairingExpires = 0;
  private observers = new Set<WebSocket>();
  private allowedHosts = new Set<string>();
  constructor(options: HostOptions = {}) {
    super();
    this.options = {
      address: "127.0.0.1",
      port: 8787,
      players: 4,
      gameName: "LocalPad Playground",
      webRoot: resolve("web"),
      timeoutMs: 750,
      recoveryMs: 30000,
      sessionMs: 8 * 3600000,
      pairingMs: 10 * 60000,
      approval: false,
      debug: false,
      tlsCert: "",
      tlsKey: "",
      ...options,
    };
    if (
      !Number.isInteger(this.options.players) ||
      this.options.players < 1 ||
      this.options.players > 4
    )
      throw Error("Players must be 1–4");
    this.players = Array.from(
      { length: this.options.players },
      () => new Player(),
    );
    if (!!this.options.tlsCert !== !!this.options.tlsKey)
      throw Error("Both TLS certificate and key are required");
    const handler = (
      req: IncomingMessage,
      res: import("node:http").ServerResponse,
    ) => {
      void this.http(req, res).catch(() => {
        if (!res.headersSent) res.writeHead(500);
        res.end("LocalPad request failed");
      });
    };
    this.server = this.options.tlsCert
      ? createSecureServer(
          { cert: this.options.tlsCert, key: this.options.tlsKey },
          handler,
        )
      : createServer(handler);
    this.sockets = new WebSocketServer({
      noServer: true,
      maxPayload: 2048,
      perMessageDeflate: false,
    });
    this.server.on("upgrade", (req, socket, head) => {
      if (
        !this.validHost(req) ||
        !this.validOrigin(req) ||
        req.url !== "/socket" ||
        this.sockets.clients.size >= 32
      ) {
        socket.destroy();
        return;
      }
      this.sockets.handleUpgrade(req, socket, head, (ws) => this.accept(ws));
    });
  }
  async start() {
    this.expires = Date.now() + this.options.sessionMs;
    this.pairingExpires = Date.now() + this.options.pairingMs;
    await new Promise<void>((ok, fail) => {
      this.server.once("error", fail);
      this.server.listen(this.options.port, this.options.address, () => {
        this.server.off("error", fail);
        ok();
      });
    });
    const address = this.server.address();
    if (address && typeof address !== "string")
      this.options.port = address.port;
    this.allowedHosts.add(`${this.options.address}:${this.options.port}`);
    if (this.options.address === "127.0.0.1")
      this.allowedHosts.add(`localhost:${this.options.port}`);
    this.timer = setInterval(() => this.sweep(), 100);
    return this;
  }
  get url() {
    return `${this.options.tlsCert ? "https" : "http"}://${this.options.address}:${this.options.port}`;
  }
  get pairingUrl() {
    return `${this.url}/controller#token=${this.pairingToken}`;
  }
  get hostUrl() {
    return `${this.url}/#admin=${this.adminToken}`;
  }
  getPlayer(id: number) {
    if (!Number.isInteger(id) || !this.players[id - 1])
      throw Error("Invalid player");
    return this.players[id - 1];
  }
  player(id: number) {
    return this.getPlayer(id);
  }
  endFrame() {
    this.players.forEach((p) => p.endFrame());
  }
  rotatePairing() {
    this.pairingToken = secret();
    this.pairingExpires = Date.now() + this.options.pairingMs;
  }
  private validHost(req: IncomingMessage) {
    return this.allowedHosts.has(req.headers.host ?? "");
  }
  private validOrigin(req: IncomingMessage) {
    try {
      return (
        !req.headers.origin ||
        new URL(req.headers.origin).host === req.headers.host
      );
    } catch {
      return false;
    }
  }
  private async http(
    req: IncomingMessage,
    res: import("node:http").ServerResponse,
  ) {
    if (!this.validHost(req)) {
      res.writeHead(403).end();
      return;
    }
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'self'; connect-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; object-src 'none'; frame-ancestors 'none'",
    );
    const url = new URL(req.url ?? "/", this.url);
    if (url.pathname === "/api/pairing") {
      if (
        !equal(
          req.headers.authorization?.replace("Bearer ", ""),
          this.adminToken,
        )
      ) {
        res.writeHead(403).end();
        return;
      }
      if (Date.now() > this.pairingExpires) this.rotatePairing();
      res.setHeader("Cache-Control", "no-store");
      res.setHeader("Content-Type", "application/json");
      res.end(
        JSON.stringify({
          url: this.pairingUrl,
          qr: await QRCode.toDataURL(this.pairingUrl),
          gameName: this.options.gameName,
          sessionId: this.sessionId,
          gameToken: this.gameToken,
        }),
      );
      return;
    }
    try {
      const path =
        url.pathname === "/" || url.pathname === "/controller"
          ? "/index.html"
          : decodeURIComponent(url.pathname);
      const file = resolve(this.options.webRoot, "." + path);
      if (
        !file.startsWith(resolve(this.options.webRoot) + importPathSeparator())
      ) {
        res.writeHead(403).end();
        return;
      }
      const data = await readFile(file);
      res.setHeader(
        "Content-Type",
        (
          {
            ".html": "text/html",
            ".js": "text/javascript",
            ".css": "text/css",
            ".svg": "image/svg+xml",
            ".png": "image/png",
            ".webmanifest": "application/manifest+json",
          } as Record<string, string>
        )[extname(file)] ?? "application/octet-stream",
      );
      res.setHeader("Cache-Control", "no-cache");
      res.end(data);
    } catch {
      res.writeHead(404).end("LocalPad: run npm run build first.");
    }
  }
  private send(ws: WebSocket, data: unknown) {
    if (ws.readyState === WebSocket.OPEN && ws.bufferedAmount < 65536)
      ws.send(JSON.stringify(data));
  }
  private slots() {
    return this.players.map((p, i) => ({
      playerId: i + 1,
      connected: p.connected,
      occupied: [...this.controllers.values()].some((c) => c.slot === i + 1),
      locked: this.locked.has(i + 1),
      name: this.names.get(i + 1) ?? `Player ${i + 1}`,
    }));
  }
  private broadcast() {
    const msg = { type: "slots", slots: this.slots() };
    for (const c of this.controllers.values())
      if (c.socket) this.send(c.socket, msg);
  }
  private accept(ws: WebSocket) {
    const log = (category: string, message: string) => {
      if (this.options.debug)
        console.debug(
          JSON.stringify({
            category: `LOCALPAD:${category}`,
            message,
            time: new Date().toISOString(),
          }),
        );
    };
    let controller: Controller | undefined,
      admin = false,
      count = 0,
      window = Date.now();
    const authTimer = setTimeout(
      () => ws.close(4001, "Handshake timeout"),
      5000,
    );
    ws.on("error", () => {});
    ws.on("message", (raw, binary) => {
      try {
        const now = Date.now();
        if (now > this.expires) {
          ws.close(4003, "Session expired");
          return;
        }
        if (now - window >= 1000) {
          count = 0;
          window = now;
        }
        if (++count > 300) throw Error("Rate limit");
        if (binary) {
          if (!controller?.approved || !controller.slot)
            throw Error("Join a player first");
          const bytes = new Uint8Array(raw as Buffer);
          const packet = decode(
            bytes.buffer.slice(
              bytes.byteOffset,
              bytes.byteOffset + bytes.byteLength,
            ),
          );
          if (
            controller.sequence !== undefined &&
            !newer(packet.sequence, controller.sequence)
          ) {
            controller.quality.stale++;
            return;
          }
          if (controller.sequence !== undefined)
            controller.quality.gaps += Math.min(
              10000,
              ((packet.sequence - controller.sequence) >>> 0) - 1,
            );
          controller.sequence = packet.sequence;
          controller.last = now;
          controller.quality.packets++;
          const p = this.player(controller.slot);
          p.update(packet);
          p.connected = true;
          this.emit("input", controller.slot, p);
          this.publish(controller.slot);
          return;
        }
        const m = JSON.parse(raw.toString());
        if (!m || typeof m !== "object") throw Error("Invalid message");
        if (m.type === "hello") {
          if (controller || admin || this.games.has(ws))
            throw Error("Already authenticated");
          if (m.version !== VERSION) throw Error("Incompatible protocol");
          if (equal(m.game, this.gameToken)) {
            clearTimeout(authTimer);
            this.games.add(ws);
            this.send(ws, { type: "game-ready" });
            this.players.forEach((_p, i) => this.publish(i + 1));
            return;
          }
          if (equal(m.admin, this.adminToken)) {
            admin = true;
            clearTimeout(authTimer);
            this.observers.add(ws);
            this.send(ws, { type: "admin", slots: this.slots() });
            return;
          }
          let c: Controller | undefined;
          if (
            typeof m.controllerId === "string" &&
            typeof m.resume === "string"
          ) {
            c = this.controllers.get(m.controllerId);
            if (!c || !equal(m.resume, c.resume) || now > c.expires)
              throw Error("Recovery expired. Scan the QR again.");
            if (c.socket && c.socket.readyState === WebSocket.OPEN)
              throw Error("Controller already connected");
            c.quality.reconnects++;
          } else {
            if (now > this.pairingExpires || !equal(m.token, this.pairingToken))
              throw Error("Pairing expired. Scan the QR again.");
            if (this.controllers.size >= 12) throw Error("Host is full");
            c = {
              id: randomUUID(),
              resume: secret(),
              name: typeof m.name === "string" ? m.name.slice(0, 40) : "Phone",
              slot: 0,
              last: now,
              expires: now + this.options.recoveryMs,
              quality: new Quality(),
              approved: !this.options.approval,
            };
            this.controllers.set(c.id, c);
          }
          controller = c;
          log("PAIRING", "Controller authenticated");
          c.socket = ws;
          c.sequence = undefined;
          c.last = now;
          c.expires = now + this.options.recoveryMs;
          if (c.slot) this.player(c.slot).reset();
          clearTimeout(authTimer);
          this.send(ws, {
            type: "welcome",
            controllerId: c.id,
            resume: c.resume,
            connectionId: randomUUID(),
            sessionId: this.sessionId,
            gameName: this.options.gameName,
            playerId: c.slot,
            approved: c.approved,
            recommendedProfile: this.recommendation,
            slots: this.slots(),
          });
          return;
        }
        if (admin) {
          this.admin(m);
          return;
        }
        if (!controller) throw Error("Authenticate first");
        controller.last = now;
        controller.expires = now + this.options.recoveryMs;
        if (m.type === "join") {
          if (!controller.approved) throw Error("Waiting for host approval");
          this.assign(controller, Number(m.playerId));
        } else if (m.type === "ping" && Number.isFinite(m.time)) {
          this.send(ws, { type: "pong", time: m.time });
        } else if (m.type === "quality" && Number.isFinite(m.rtt)) {
          controller.quality.add(m.rtt);
          if (controller.slot)
            this.player(controller.slot).latency = controller.quality.current;
        } else if (m.type === "mapping") {
          if (
            !m.actions ||
            typeof m.actions !== "object" ||
            Array.isArray(m.actions) ||
            Object.keys(m.actions).length > 24
          )
            throw Error("Invalid action mapping");
          const bindings: string[] = [
            ...BUTTONS,
            "lx",
            "ly",
            "rx",
            "ry",
            "lt",
            "rt",
          ];
          for (const [name, binding] of Object.entries(m.actions))
            if (
              name.length > 40 ||
              typeof binding !== "string" ||
              !bindings.includes(binding)
            )
              throw Error("Invalid action mapping");
          this.mappings.set(controller.id, { ...m.actions });
        } else if (m.type === "neutral") {
          if (controller.slot)
            this.player(controller.slot).update({
              buttons: 0,
              lx: 0,
              ly: 0,
              rx: 0,
              ry: 0,
              lt: 0,
              rt: 0,
            });
          if (controller.slot) this.publish(controller.slot);
        } else if (m.type === "leave") {
          this.remove(controller.id);
          controller = undefined;
          ws.close(1000);
        }
      } catch (e) {
        log("HOST", "Invalid request rejected");
        this.send(ws, {
          type: "error",
          message: e instanceof Error ? e.message : "Invalid message",
        });
        if (!controller || binary) ws.close(4002, "Invalid request");
      }
    });
    ws.on("close", () => {
      log("RECONNECT", "Connection closed; neutralizing input");
      clearTimeout(authTimer);
      this.observers.delete(ws);
      this.games.delete(ws);
      if (controller?.socket === ws) {
        controller.socket = undefined;
        controller.expires = Date.now() + this.options.recoveryMs;
        controller.quality.disconnects++;
        if (controller.slot) {
          this.player(controller.slot).reset();
          this.emit("disconnect", controller.slot);
          this.publish(controller.slot);
        }
        this.broadcast();
      }
    });
  }
  private assign(c: Controller, slot: number) {
    this.getPlayer(slot);
    if (
      this.locked.has(slot) ||
      [...this.controllers.values()].some(
        (other) => other !== c && other.slot === slot,
      )
    )
      throw Error("Player unavailable");
    if (c.slot && c.slot !== slot) {
      this.player(c.slot).reset();
      this.publish(c.slot);
    }
    c.slot = slot;
    this.player(slot).reset();
    this.player(slot).connected = true;
    if (c.socket) this.send(c.socket, { type: "assigned", playerId: slot });
    this.emit("connect", slot);
    this.publish(slot);
    this.broadcast();
  }
  private admin(m: any) {
    if (m.type === "lock") {
      this.getPlayer(m.playerId);
      if (m.locked) this.locked.add(m.playerId);
      else this.locked.delete(m.playerId);
    } else if (m.type === "rename") {
      this.getPlayer(m.playerId);
      this.names.set(m.playerId, String(m.name).slice(0, 40));
    } else if (m.type === "remove") this.remove(String(m.controllerId));
    else if (m.type === "assign") {
      const c = this.controllers.get(m.controllerId);
      if (c) this.assign(c, m.playerId);
    } else if (m.type === "approve") {
      const c = this.controllers.get(m.controllerId);
      if (c) {
        c.approved = true;
        if (c.socket) this.send(c.socket, { type: "approved" });
      }
    } else if (m.type === "haptic") this.haptic(m.playerId, [30, 30, 60]);
    else if (m.type === "swap") {
      const a = [...this.controllers.values()].find((c) => c.slot === m.a),
        b = [...this.controllers.values()].find((c) => c.slot === m.b);
      this.getPlayer(m.a);
      this.getPlayer(m.b);
      this.player(m.a).reset();
      this.player(m.b).reset();
      this.publish(m.a);
      this.publish(m.b);
      if (a) {
        a.slot = m.b;
        if (a.socket)
          this.send(a.socket, { type: "assigned", playerId: a.slot });
      }
      if (b) {
        b.slot = m.a;
        if (b.socket)
          this.send(b.socket, { type: "assigned", playerId: b.slot });
      }
    }
    this.broadcast();
  }
  remove(id: string) {
    const c = this.controllers.get(id);
    if (!c) return;
    this.controllers.delete(id);
    this.mappings.delete(id);
    if (c.slot) {
      this.player(c.slot).reset();
      this.emit("disconnect", c.slot);
      this.publish(c.slot);
    }
    c.socket?.close(4004, "Removed by host");
    this.broadcast();
  }
  haptic(playerId: number, pattern: number[]) {
    const c = [...this.controllers.values()].find((c) => c.slot === playerId);
    if (c?.socket)
      this.send(c.socket, {
        type: "haptic",
        pattern: pattern.slice(0, 10).map((n) => Math.max(0, Math.min(300, n))),
      });
  }
  private sweep() {
    const now = Date.now();
    if (now > this.expires) {
      for (const ws of this.sockets.clients) ws.close(4003, "Session expired");
      this.players.forEach((p) => p.reset());
      return;
    }
    for (const c of this.controllers.values()) {
      if (c.socket && now - c.last > this.options.timeoutMs) {
        if (c.slot) this.player(c.slot).reset();
        c.socket.terminate();
      }
      if (!c.socket && now > c.expires) this.remove(c.id);
    }
    const data = {
      type: "snapshot",
      slots: this.slots(),
      controllers: [...this.controllers.values()].map((c) => ({
        id: c.id,
        name: c.name,
        playerId: c.slot,
        approved: c.approved,
        quality: {
          rtt: c.quality.current,
          average: c.quality.average,
          jitter: c.quality.jitter,
          packets: c.quality.packets,
          gaps: c.quality.gaps,
          stale: c.quality.stale,
          reconnects: c.quality.reconnects,
        },
        state: c.slot ? this.player(c.slot).state : null,
        connected: !!c.socket,
      })),
    };
    for (const ws of this.observers) this.send(ws, data);
  }
  async stop() {
    if (this.timer) clearInterval(this.timer);
    this.players.forEach((p) => p.reset());
    for (const ws of this.sockets.clients) ws.terminate();
    this.controllers.clear();
    await new Promise<void>((r) => this.sockets.close(() => r()));
    await new Promise<void>((r) => this.server.close(() => r()));
  }
}
function importPathSeparator() {
  return process.platform === "win32" ? "\\" : "/";
}
