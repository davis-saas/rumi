export const LATE_GRACE = 700; // a move sent at the last moment still counts
export const BACK_GRACE = 5_000; // the least a player gets after coming back

/**
 * The countdown of one turn. It keeps two times: `deadline`, what the settings allow, and `due`, when the
 * turn really ends. They differ while the player is away, or has just come back.
 * Infinity stands for "no limit".
 */
export class TurnClock {
  constructor({ clock, onExpire }) {
    this.clock = clock;
    this.onExpire = onExpire;
    this.deadline = Infinity;
    this.due = Infinity;
    this.graceGiven = false;
    this.pausedAt = null;
    this.timer = null;
  }

  /** What players see: a time in ms, or null when nothing is counting down. */
  get endsAt() {
    return this.pausedAt !== null || this.due === Infinity ? null : this.due;
  }

  start(seconds) {
    this.deadline = seconds ? this.clock.now() + seconds * 1000 : Infinity;
    this.due = this.deadline;
    this.graceGiven = false;
    this.pausedAt = null;
    this.#schedule();
  }

  /** The player is away: at most `ms` from now. */
  playerAway(ms) {
    this.due = Math.min(this.due, this.clock.now() + ms);
    this.#schedule();
  }

  /** The player is here again and gets their time back. Coming back late adds a few seconds, once in a turn. */
  playerBack() {
    const least = this.clock.now() + BACK_GRACE;
    if (!this.graceGiven && least > this.deadline) {
      this.graceGiven = true;
      this.deadline = least;
    }
    this.due = this.deadline;
    this.#schedule();
  }

  pause() {
    this.pausedAt ??= this.clock.now();
    this.#schedule();
  }

  /** Carries on with the time that was left. */
  resume() {
    if (this.pausedAt === null) return;
    const gap = this.clock.now() - this.pausedAt;
    this.deadline += gap;
    this.due += gap;
    this.pausedAt = null;
    this.#schedule();
  }

  stop() {
    this.due = Infinity;
    this.#schedule();
  }

  /** For Room.save(). JSON has no Infinity, so null stands for "no limit" there. */
  save() {
    const { deadline, due, graceGiven, pausedAt } = this;
    const orNull = (time) => (time === Infinity ? null : time);
    return { deadline: orNull(deadline), due: orNull(due), graceGiven, pausedAt };
  }

  /** Takes over what save() gave, all of it `later` ms later. Nothing counts down before the next call. */
  restore({ deadline, due, graceGiven, pausedAt }, later) {
    this.deadline = deadline === null ? Infinity : deadline + later;
    this.due = due === null ? Infinity : due + later;
    this.graceGiven = graceGiven;
    this.pausedAt = pausedAt === null ? null : pausedAt + later;
  }

  #schedule() {
    this.clock.clearTimeout(this.timer);
    this.timer = null;
    if (this.endsAt === null) return;
    const wait = Math.max(0, this.endsAt + LATE_GRACE - this.clock.now());
    this.timer = this.clock.setTimeout(this.onExpire, wait);
  }
}
