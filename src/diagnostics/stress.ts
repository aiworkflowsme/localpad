import type { LocalPadTransport } from "../transports/index.js";
/** Explicit development-only wrapper. Dropped sequence numbers measure injected loss. */
export class StressTransport implements LocalPadTransport {
  private timers = new Set<ReturnType<typeof setTimeout>>();
  constructor(
    private inner: LocalPadTransport,
    private options: { latency: number; jitter: number; drop: number },
  ) {}
  get bufferedAmount() {
    return this.inner.bufferedAmount;
  }
  send(data: ArrayBuffer | string) {
    if (Math.random() < this.options.drop) return true;
    const timer = setTimeout(
      () => {
        this.timers.delete(timer);
        this.inner.send(data);
      },
      Math.max(
        0,
        this.options.latency + (Math.random() * 2 - 1) * this.options.jitter,
      ),
    );
    this.timers.add(timer);
    return true;
  }
  close() {
    for (const timer of this.timers) clearTimeout(timer);
    this.timers.clear();
    this.inner.close();
  }
}
