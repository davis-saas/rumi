/** Allows `max` hits per key in a window that opens with the first hit. */
export class WindowLimit {
  constructor({ max, windowMs, now }) {
    this.max = max;
    this.windowMs = windowMs;
    this.now = now;
    this.windows = new Map(); // key -> { until, hits }
  }

  isFull(key) {
    const running = this.windows.get(key);
    return running !== undefined && this.now() < running.until && running.hits >= this.max;
  }

  hit(key) {
    const running = this.windows.get(key);
    if (running && this.now() < running.until) running.hits++;
    else this.windows.set(key, { until: this.now() + this.windowMs, hits: 1 });
  }

  /** Forgets windows that are over, so the map can't grow for ever. */
  sweep() {
    for (const [key, { until }] of this.windows) if (this.now() >= until) this.windows.delete(key);
  }
}

/** Per connection: a burst of `size` messages, refilled at `perSecond`. */
export class MessageBucket {
  constructor({ size = 30, perSecond = 15, strikesAllowed = 60, now }) {
    Object.assign(this, { size, perSecond, strikesAllowed, now });
    this.tokens = size;
    this.strikes = 0;
    this.checkedAt = now();
  }

  /** 'ok', 'tooFast', or 'flood' for a connection that kept going long after being told. */
  take() {
    const now = this.now();
    const refill = (Math.max(0, now - this.checkedAt) / 1000) * this.perSecond;
    this.checkedAt = now;
    this.tokens = Math.min(this.size, this.tokens + refill);
    if (this.tokens === this.size) this.strikes = 0;
    if (this.tokens >= 1) {
      this.tokens--;
      return 'ok';
    }
    this.strikes++;
    return this.strikes > this.strikesAllowed ? 'flood' : 'tooFast';
  }
}
