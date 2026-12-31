// What a page talks to the table with, online. To client/net.js these are WebSockets, and to the Desk (table/desk.js) the
// lines at the other end:
//
//   HostSocket    from the host's own page to the table in it
//   GuestSocket   from a guest's page to the host's, over the connection in peers.js
//
// Several conversations follow each other over one connection: a page that gets no answer hangs up and calls again. So
// everything that is sent starts with the number of its conversation, and what comes late for an old one is left alone.
//
//   7+         a guest calls
//   7+a,b,c    the host answers, and shows that he is the host: see proof.js. An older version of the page only says 7+
//   7 {...}    a message, either way
//   7-         hangs up, either way

import { MessageBucket } from '../../table/limits.js';
import { Peers } from './peers.js';
import { proofOf } from './proof.js';

const CONNECTING = 0;
const OPEN = 1;
const CLOSING = 2;
const CLOSED = 3;

const FRAME = /^(\d{1,9})([+ -])(.*)$/s;
const CALLS = { size: 10, perSecond: 1 }; // how often one connection may call. Much more than a page ever does.

const later = queueMicrotask; // timers are slow in a hidden page

function read(frame) {
  const [, number, kind, text] = FRAME.exec(frame) ?? [];
  return { number: Number(number), kind, text };
}

/** The part of a WebSocket that client/net.js uses. */
class Socket {
  readyState = CONNECTING;
  onopen = null;
  onmessage = null;
  onclose = null;

  opened() {
    if (this.readyState !== CONNECTING) return;
    this.readyState = OPEN;
    this.onopen?.();
  }

  heard(text) {
    if (this.readyState === OPEN) this.onmessage?.({ data: text });
  }

  ended() {
    if (this.readyState === CLOSED) return;
    this.readyState = CLOSED;
    this.onclose?.();
  }
}

/** The host's page at its own table. `caller` is what Desk.opened() wants to know about it. */
export class HostSocket extends Socket {
  #desk;
  #line;
  #connection = null;

  constructor(desk, caller) {
    super();
    this.#desk = desk;
    this.#line = {
      open: true,
      unsent: 0,
      send: (text) => later(() => this.heard(text)),
      close: () => {
        this.#line.open = false;
        later(() => this.#end());
      },
    };
    later(() => {
      if (this.readyState !== CONNECTING) return;
      this.#connection = desk.opened(this.#line, caller);
      this.opened();
    });
  }

  send(text) {
    if (this.readyState === OPEN) later(() => this.#desk.received(this.#connection, text));
  }

  close() {
    if (this.readyState >= CLOSING) return;
    this.readyState = CLOSING;
    later(() => this.#end()); // after what was sent before
  }

  #end() {
    if (this.readyState === CLOSED) return;
    this.#line.open = false;
    if (this.#connection) this.#desk.closed(this.#connection);
    this.ended();
  }
}

let calls = 0;

/**
 * A guest's page at the table of a friend. Stays CONNECTING until the host answers, however long that takes. `seat` is the
 * one to go back to, { token, proves }, or null for somebody new. With `proves` only a host who shows that he knows the
 * token is taken for the host.
 */
export class GuestSocket extends Socket {
  #peers;
  #seat;
  #number = ++calls;
  #called = new Set(); // links to everyone who says they are the host
  #host = null; // the one who is
  proves = false; // whether he has shown it

  constructor(peers, seat) {
    super();
    this.#peers = peers;
    this.#seat = seat;
    this.call();
  }

  /** Calls every host that hasn't been called yet. After a reload the old one may still seem to be there. */
  call() {
    // The direct way came late: call again, over that one.
    if (this.#host?.round && this.#peers.links.some((link) => !link.round)) return void this.ended();
    if (this.readyState !== CONNECTING) return;
    for (const link of this.#peers.links) {
      if (this.#called.has(link)) continue;
      this.#called.add(link);
      link.send(`${this.#number}+`);
    }
  }

  hear(link, frame) {
    const { number, kind, text } = read(frame);
    if (number !== this.#number || !this.#called.has(link)) return;
    if (kind === '+') this.#answered(link, text);
    else if (kind === ' ') this.heard(text);
    else {
      this.lose(link);
      if (this.#called.size === 0) this.ended();
    }
  }

  /** The first one who may be the host is the host. */
  async #answered(link, proofs) {
    // Somebody new has no secret yet. What a host says about the code only tells whether both see the same connection.
    const proof = await proofOf(this.#seat?.token || this.#peers.code, link.channel).catch(() => null);
    if (this.readyState !== CONNECTING || !this.#called.has(link)) return;
    const proven = proofs.split(',').includes(proof);
    if (this.#seat?.proves && !proven) return this.#peers.refuse(link, { outdated: !proofs });
    for (const other of this.#hangUp(link)) if (other.round) other.drop(); // it would go on over the relays for nothing
    this.#host = link;
    link.isHost = true; // until then a guest goes on looking for others
    this.proves = proven;
    this.opened();
  }

  lose(link) {
    if (!this.#called.delete(link)) return;
    if (link === this.#host) this.ended();
  }

  send(text) {
    if (this.readyState === OPEN) this.#host.send(`${this.#number} ${text}`);
  }

  close() {
    if (this.readyState >= CLOSING) return;
    this.readyState = CLOSING;
    this.#hangUp();
    later(() => this.ended());
  }

  /** On everyone who was called, but for one. Returns the others. */
  #hangUp(but = null) {
    const others = [...this.#called].filter((link) => link !== but);
    for (const link of others) link.send(`${this.#number}-`);
    this.#called = new Set(but && [but]);
    return others;
  }
}

/** The host's end of a conversation with a guest: a line for the Desk. `secrets` as in openTable(). */
class GuestLine {
  constructor(link, number, desk, secrets) {
    Object.assign(this, { link, number, desk });
    this.open = true;
    this.connection = desk.opened(this, { address: link.id });
    Promise.all(secrets.map((secret) => proofOf(secret, link.channel)))
      .catch(() => [])
      .then((proofs) => { if (this.open) link.send(`${number}+${proofs}`); });
  }

  get unsent() { return this.link.unsent; }

  send(text) { this.link.send(`${this.number} ${text}`); }

  close(why) {
    if (!this.open) return;
    this.link.send(`${this.number}-`);
    if (why === 'FLOODING' || why === 'TOO_SLOW') this.link.drop();
    this.end();
  }

  end() {
    if (!this.open) return;
    this.open = false;
    later(() => this.desk.closed(this.connection)); // the Desk may be the one who hung up
  }
}

/** Everything one guest's page says. Whatever our own page would never send ends the connection. */
class Guest {
  #link;
  #desk;
  #secrets;
  #line = null;
  #calls = new MessageBucket({ now: Date.now, ...CALLS });

  constructor(link, desk, secrets) {
    this.#link = link;
    this.#desk = desk;
    this.#secrets = secrets;
  }

  hear(frame) {
    const { number, kind, text } = read(frame);
    if (!kind) return this.#link.drop();
    if (kind === '+') return this.#answer(number);
    if (number !== this.#line?.number) return;
    if (kind === ' ') this.#desk.received(this.#line.connection, text);
    else this.#line.end();
  }

  #answer(number) {
    if (this.#calls.take() !== 'ok') return this.#link.drop();
    this.#line?.end();
    this.#line = new GuestLine(this.#link, number, this.#desk, this.#secrets());
  }

  gone() { this.#line?.end(); }
}

/**
 * The host opens table `code` to guests: every one of them gets a line to the Desk. `tokens()` gives those of all seats,
 * also of seats that are gone. `onStatus` as in peers.js.
 * close() on what comes back closes it to them. Messages sent just before still arrive.
 */
export function openTable({ code, desk, tokens, onStatus }) {
  const guests = new Map(); // link -> Guest
  return new Peers({
    code,
    role: 'host',
    onStatus,
    onJoin: (link) => guests.set(link, new Guest(link, desk, () => [code, ...tokens()])),
    onText: (link, text) => guests.get(link)?.hear(text),
    onLeave: (link) => {
      guests.get(link).gone();
      guests.delete(link);
    },
  });
}

/**
 * A guest looks for table `code`, for as long as it takes. `openSocket(seat)` is for createLine() in client/net.js: closing
 * such a socket ends a conversation and not the search. close() ends that. `seat` and `proves` as in GuestSocket, `retry()`
 * and `onStatus` as in peers.js.
 */
export function findTable({ code, onStatus }) {
  let socket = null;
  const peers = new Peers({
    code,
    role: 'guest',
    onStatus,
    onJoin: () => socket?.call(),
    onText: (link, text) => socket?.hear(link, text),
    onLeave: (link) => socket?.lose(link),
  });
  return {
    code,
    openSocket: (seat) => (socket = new GuestSocket(peers, seat)),
    get proves() { return socket?.proves ?? false; },
    retry: () => peers.retry(),
    close: () => peers.close(),
  };
}
