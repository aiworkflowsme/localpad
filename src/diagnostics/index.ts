export class Quality {
  samples: number[] = [];
  packets = 0;
  gaps = 0;
  stale = 0;
  disconnects = 0;
  reconnects = 0;
  add(ms: number) {
    if (Number.isFinite(ms) && ms >= 0 && ms < 30000) {
      this.samples.push(ms);
      if (this.samples.length > 30) this.samples.shift();
    }
  }
  get current() {
    return this.samples.at(-1) ?? 0;
  }
  get average() {
    return this.samples.reduce((a, b) => a + b, 0) / (this.samples.length || 1);
  }
  get jitter() {
    return (
      this.samples
        .slice(1)
        .reduce((a, b, i) => a + Math.abs(b - this.samples[i]), 0) /
      Math.max(1, this.samples.length - 1)
    );
  }
}
