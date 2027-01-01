import { CODE_LETTERS } from '../shared/table.js';
import { cleanName } from './names.js';
import { secureInt, secureToken } from './random.js';
import { Room } from './room.js';
import { WindowLimit } from './limits.js';

export const TABLE_KEPT = 3 * 3_600_000; // with nobody connected and no game dealt yet, so invites can be sent ahead
export const MATCH_KEPT = 12 * 3_600_000; // the same once a game has been dealt
export const MAX_ROOMS = 2000;
export const EMPTY_KEPT = 60; // per address, so that nobody can fill the server alone with tables they left behind

/** How long an empty table is kept. Takes a room, or what its save() gave. */
export const keptFor = ({ roundNumber }) => (roundNumber > 0 ? MATCH_KEPT : TABLE_KEPT);

const fail = (room, error) => { throw error; };

/**
 * Every live room, by code. Opening, joining and coming back go through here because they are limited per
 * address. All three return { room, member } or { error }.
 *
 * `onBroken(room, error)` is called when a mistake shows inside a room, by its timers too. It should close() that room.
 * `onClosed(room)` is called when a table is gone for good, whatever the reason. closeAll() only stops them: they can be
 * restored from what was saved.
 * `hosted` is for a page that runs a table, just one: whoever opens it is its host.
 */
export class Rooms {
  constructor({
    clock, hosted = false, onChange = () => {}, onBroken = fail, onClosed = () => {},
    randomInt = secureInt, makeToken = secureToken, maxRooms = hosted ? 1 : MAX_ROOMS,
  }) {
    Object.assign(this, { clock, hosted, onChange, onBroken, onClosed, randomInt, makeToken, maxRooms });
    this.byCode = new Map();
    this.expiry = new Map(); // room -> timer, for rooms with nobody connected
    this.openedBy = new Map(); // room -> address
    this.wrongCodes = new WindowLimit({ max: 30, windowMs: 60_000, now: clock.now }); // typed by people
    this.lostSeats = new WindowLimit({ max: 60, windowMs: 60_000, now: clock.now }); // sent by pages, all at once after a restart
    this.roomsOpened = new WindowLimit({ max: 60, windowMs: 10 * 60_000, now: clock.now });
  }

  create(name, address) {
    if (!cleanName(name)) return { error: { code: 'BAD_NAME' } };
    if (this.roomsOpened.isFull(address) || !this.#makeSpace()) return { error: { code: 'TOO_MANY_TABLES' } };
    this.roomsOpened.hit(address);
    const room = new Room({ ...this.#outside(() => room), code: this.#newCode() });
    this.byCode.set(room.code, room);
    this.openedBy.set(room, address);
    return this.#enter(room, () => room.join(name));
  }

  /** Brings back a table from what its save() gave. Returns the room, with everyone away, or null if that is damaged. */
  restore(saved) {
    const room = Room.restore(saved, this.#outside(() => room));
    if (!room) return null;
    this.byCode.set(room.code, room);
    this.#closeInTime(room);
    return room;
  }

  /** `id`, `visitor` and `listed` as in Room.join(). */
  join(code, name, address, { id, visitor, listed } = {}) {
    if (this.wrongCodes.isFull(address)) return { error: { code: 'TOO_FAST' } };
    const room = this.#find(code);
    if (room) return this.#enter(room, () => room.join(name, { id, visitor, listed }));
    this.wrongCodes.hit(address);
    return { error: { code: 'NO_ROOM' } };
  }

  /** The right token always gets in: nobody can guess it, and other people's wrong codes must not lock anyone out. */
  resume(code, token, address) {
    const room = this.#find(code);
    const answer = room ? this.#enter(room, () => room.resume(token)) : { error: { code: 'NO_ROOM' } };
    if (!answer.error) return answer;
    if (this.lostSeats.isFull(address)) return { error: { code: 'TOO_FAST' } };
    this.lostSeats.hit(address);
    return answer;
  }

  sweepLimits() {
    this.wrongCodes.sweep();
    this.lostSeats.sweep();
    this.roomsOpened.sweep();
  }

  /** Tells every table that the clock made a jump. */
  announce() {
    for (const room of this.byCode.values()) this.#guard(room, () => room.announce());
  }

  close(room) {
    this.#stop(room);
    this.onClosed(room);
  }

  closeAll() {
    for (const room of this.byCode.values()) this.#stop(room);
  }

  #stop(room) {
    room.close();
    this.clock.clearTimeout(this.expiry.get(room));
    this.expiry.delete(room);
    this.openedBy.delete(room);
    this.byCode.delete(room.code);
  }

  /** What a room needs from outside. `roomOf()` gives that room, for when one of its timers fails. */
  #outside(roomOf) {
    const { clock, hosted, randomInt, makeToken } = this;
    return {
      clock: {
        now: clock.now,
        setTimeout: (act, ms) => clock.setTimeout(() => this.#guard(roomOf(), act), ms),
        clearTimeout: clock.clearTimeout,
        get epoch() { return clock.epoch; },
      },
      hosted,
      randomInt,
      makeToken,
      onChange: (room) => this.#roomChanged(room),
    };
  }

  #find(code) {
    return this.byCode.get(code.trim().toUpperCase());
  }

  #enter(room, enter) {
    const answer = this.#guard(room, enter);
    return this.byCode.has(room.code) ? { room, ...answer } : { error: { code: 'NO_ROOM' } }; // it may just have failed
  }

  /** A mistake inside one table must not touch the others. */
  #guard(room, act) {
    try {
      return act();
    } catch (error) {
      this.onBroken(room, error);
      return undefined;
    }
  }

  /** When the server is full, the table that has been empty for longest without ever having had a game makes way. A host's never does. */
  #makeSpace() {
    if (this.byCode.size < this.maxRooms) return true;
    const unused = [...this.expiry.keys()].find((room) => room.roundNumber === 0 && !room.hostId); // oldest first
    if (unused) this.close(unused);
    return Boolean(unused);
  }

  #newCode() {
    let code;
    do {
      code = Array.from({ length: 4 }, () => CODE_LETTERS[this.randomInt(CODE_LETTERS.length)]).join('');
    } while (this.byCode.has(code));
    return code;
  }

  #roomChanged(room) {
    if (room.members.size === 0) {
      this.close(room);
      return;
    }
    if (room.anyoneConnected) {
      this.clock.clearTimeout(this.expiry.get(room));
      this.expiry.delete(room);
    } else if (!this.expiry.has(room)) {
      this.#closeInTime(room);
      const sameAddress = [...this.expiry.keys()].filter((empty) => this.openedBy.get(empty) === this.openedBy.get(room));
      if (sameAddress.length > EMPTY_KEPT) this.close(sameAddress[0]); // the one that has been empty for longest
    }
    this.#guard(room, () => this.onChange(room));
  }

  #closeInTime(room) {
    this.expiry.set(room, this.clock.setTimeout(() => this.close(room), keptFor(room)));
  }
}
