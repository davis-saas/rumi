const BEAT = 1_000;
const GAP = 3_000; // longer than this between two looks at the time: the page stood still. A hidden page may beat only once a second.

const ownClock = { now: () => Date.now(), setTimeout: (act, ms) => setTimeout(act, ms), clearTimeout: (id) => clearTimeout(id) };

/**
 * The time of a table that runs on a page. A phone that sleeps stops the page, and then nobody can play, so that time
 * doesn't count: now() is the real time without it, and what setTimeout() was given waits that much longer.
 *
 * Every look at the time notices a gap, so whatever comes first on waking, a timer or a message, already has the right
 * time. `epoch` is another number after every gap, and on every page: when it changes, clocks that follow this one have
 * to be set again. `onGap(ms)` is called a moment after a gap, never in the middle of something. Below zero, `ms` says
 * that somebody set the clock back.
 *
 * `real` is the clock underneath; the tests bring their own.
 */
export class TableClock {
  constructor({ onGap = () => {}, real = ownClock } = {}) {
    Object.assign(this, { onGap, real });
    this.stood = 0; // all the time that didn't count, in ms
    this.lookedAt = real.now();
    this.epoch = this.lookedAt;
    this.#beat();
  }

  now = () => {
    const time = this.real.now();
    const passed = time - this.lookedAt;
    this.lookedAt = time;
    if (passed > GAP || passed < 0) {
      this.stood += passed;
      this.epoch++;
      this.real.setTimeout(() => this.onGap(passed), 0);
    }
    return time - this.stood;
  };

  setTimeout = (act, ms) => {
    const due = this.now() + ms;
    const timer = {};
    const wait = (left) => {
      timer.id = this.real.setTimeout(() => {
        const rest = due - this.now();
        if (rest > 0) wait(rest);
        else act();
      }, left);
    };
    wait(ms);
    return timer;
  };

  clearTimeout = (timer) => {
    if (timer) this.real.clearTimeout(timer.id);
  };

  /** No more beats. Whoever set timers clears them. */
  stop() {
    this.real.clearTimeout(this.beat);
  }

  #beat() {
    this.beat = this.real.setTimeout(() => {
      this.now();
      this.#beat();
    }, BEAT);
  }
}
