export interface LocalPadTransport {
  readonly bufferedAmount: number;
  send(data: ArrayBuffer | string): boolean;
  close(): void;
}
export class WebSocketTransport implements LocalPadTransport {
  constructor(public socket: WebSocket) {}
  get bufferedAmount() {
    return this.socket.bufferedAmount;
  }
  send(data: ArrayBuffer | string) {
    if (this.socket.readyState !== WebSocket.OPEN || this.bufferedAmount > 4096)
      return false;
    this.socket.send(data);
    return true;
  }
  close() {
    this.socket.close();
  }
}
/** Native adapters implement this contract; no browser Bluetooth capability is assumed. */
export interface NativeBridge {
  send(packet: ArrayBuffer): boolean;
  close(): void;
  bufferedAmount: number;
}
export class BLETransport implements LocalPadTransport {
  constructor(private bridge: NativeBridge) {}
  get bufferedAmount() {
    return this.bridge.bufferedAmount;
  }
  send(data: ArrayBuffer | string) {
    if (typeof data === "string") throw Error("Use native handshake channel");
    return this.bridge.send(data);
  }
  close() {
    this.bridge.close();
  }
}
export class UDPTransport extends BLETransport {}
export class WebRTCTransport implements LocalPadTransport {
  constructor(private channel: RTCDataChannel) {}
  get bufferedAmount() {
    return this.channel.bufferedAmount;
  }
  send(data: ArrayBuffer | string) {
    if (this.channel.readyState !== "open" || this.bufferedAmount > 4096)
      return false;
    if (typeof data === "string") this.channel.send(data);
    else this.channel.send(data);
    return true;
  }
  close() {
    this.channel.close();
  }
}
