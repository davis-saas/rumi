// What a page talks to the table with, online. To client/net.js these are WebSockets, and to the Desk (table/desk.js) the
// lines at the other end:
//
//   HostSocket    from the host's own page to the table in it
//   GuestSocket   from a guest's page to the host's, over the connection in peers.js
//
// Several conversations follow each other over one connection: a page that gets no answer hangs up and calls again. So
// everything that is sent starts with the number of its conversation, and what comes late for an old one is left alone.
//
//   7+         a guest calls, and the host answers the same
//   7 {...}    a message, either way
//   7-         hangs up, either way

import { MessageBucket } from '../../table/limits.js';
import { Peers } from './peers.js';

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

/** A guest's page at the table of a friend. Stays CONNECTING until the host answers, however long that takes. */
export class GuestSocket extends Socket {
  #peers;
  #number = ++calls;
  #host = null;

  constructor(peers) {
    super();
    this.#peers = peers;
    this.call();
  }

  /** Calls the host, if there is one and it hasn't been called yet. After a reload the old one may still seem to be there. */
  call() {
    if (this.readyState !== CONNECTING || this.#host) return;
    this.#host = this.#peers.links.at(-1) ?? null;
    this.#host?.send(`${this.#number}+`);
  }

  hear(link, frame) {
    const { number, kind, text } = read(frame);
    if (link !== this.#host || number !== this.#number) return;
    if (kind === '+') this.opened();
    else if (kind === ' ') this.heard(text);
    else this.ended();
  }

  lose(link) {
    if (link !== this.#host) return;
    this.#host = null;
    if (this.readyState === CONNECTING) this.call();
    else this.ended();
  }

  send(text) {
    if (this.readyState === OPEN) this.#host.send(`${this.#number} ${text}`);
  }

  close() {
    if (this.readyState >= CLOSING) return;
    this.readyState = CLOSING;
    this.#host?.send(`${this.#number}-`);
    later(() => this.ended());
  }
}

/** The host's end of a conversation with a guest: a line for the Desk. */
class GuestLine {
  constructor(link, number, desk) {
    Object.assign(this, { link, number, desk });
    this.open = true;
    this.connection = desk.opened(this, { address: link.id });
    link.send(`${number}+`);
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
  #line = null;
  #calls = new MessageBucket({ now: Date.now, ...CALLS });

  constructor(link, desk) {
    this.#link = link;
    this.#desk = desk;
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
    this.#line = new GuestLine(this.#link, number, this.#desk);
  }

  gone() { this.#line?.end(); }
}

/**
 * The host opens table `code` to guests: every one of them gets a line to the Desk. `onStatus` as in peers.js.
 * close() on what comes back closes it to them. Messages sent just before still arrive.
 */
export function openTable({ code, desk, onStatus }) {
  const guests = new Map(); // link -> Guest
  return new Peers({
    code,
    role: 'host',
    onStatus,
    onJoin: (link) => guests.set(link, new Guest(link, desk)),
    onText: (link, text) => guests.get(link)?.hear(text),
    onLeave: (link) => {
      guests.get(link).gone();
      guests.delete(link);
    },
  });
}

/**
 * A guest looks for table `code`, for as long as it takes. `openSocket()` is for createLine() in client/net.js: closing
 * such a socket ends a conversation and not the search. close() ends that. `retry()` and `onStatus` as in peers.js.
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
    openSocket: () => (socket = new GuestSocket(peers)),
    retry: () => peers.retry(),
    close: () => peers.close(),
  };
}
