// The connection between the browsers at one table. They find each other through public relays and then talk directly.
// The host talks to every guest, guests only to the host.
//
// Trystero does the finding and connecting. What it needs help with:
//   - A page keeps its name there for life, so a guest who comes back has the same one. Every time two pages connect they get
//     a Link of their own, and what belongs to an old one can't end up in a new one.
//   - A phone that slept, or changed networks, has connections that look alive and are not. Then everything starts over.

import {
  ALONE_AT_MOST, ALONE_FOR, APP, FALLBACK, FALLBACK_AFTER, GREETING_WITHIN, ICE_SERVERS, LARGEST_MESSAGE, MAX_PEERS,
  NOT_SOONER, PROTOCOL, RELAYS, SLEPT, UNREACHABLE_AFTER,
} from './config.js';
import { channelOf } from './proof.js';
import { RelaySocket } from './relay.js';

const BEAT = 2000;
const LAST_WORDS = 300; // how long leaving waits for what is still to be sent
const FRAME = 100; // more than socket.js puts around a message

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

let current = null; // a page is at one table at a time
let leaving = Promise.resolve(); // Trystero gives back the old room to whoever enters it again before it is left

/** One connection to another page, from its beginning to its end. */
class Link {
  #connection;
  #action;
  #sending = Promise.resolve();

  constructor(id, connection, action, role) {
    this.id = id;
    this.channel = channelOf(connection, role); // for proof.js
    this.#connection = connection;
    this.#action = action;
    this.up = true;
    this.unsent = 0; // about how many bytes still wait to go out
  }

  /** One after the other: a long message takes longer, and the next one would overtake it. */
  send(text) {
    this.unsent += text.length;
    this.#sending = this.#sending
      .then(() => this.up && this.#action.send(text, { target: this.id }))
      .catch(() => this.drop()) // a hole in the conversation is worse than its end
      .then(() => { this.unsent -= text.length; });
  }

  get sent() { return this.#sending; }

  get broken() { return !this.up || this.#connection.connectionState === 'closed'; }

  /** Hangs up. onLeave follows a little later. */
  drop() { this.#connection.close(); }
}

const isOpen = (socket) => socket.readyState === WebSocket.OPEN;

/**
 * Connects this page to the others at table `code`, as its 'host' or as a 'guest', and does so again by itself whenever
 * that is needed, until close(). A page has one of these at a time: a new one closes the one before.
 *
 *   onJoin(link)        a guest is here, or for a guest the host. link.send(text), link.unsent, link.drop(), link.id
 *   onLeave(link)       and gone again. Once for every link, also when this page is the one that leaves.
 *   onText(link, text)  they said something. Can be anything: the page on the other side may not be ours.
 *   onStatus(status)    at the start and at every change, until close():
 *     hostHere          whether the host is connected. Always true for the host.
 *     offline           this device has no network
 *     outdated          'me' if someone at the table has a newer version of the page, 'friend' if an older one, or null
 *     unreachable       none of the places where friends find each other answers, for a while now
 */
export class Peers {
  #rooms = []; // { room, links: Trystero's name of a page -> Link }
  #stop = new AbortController();
  #renewing = false;
  #enteredAt = 0;
  #aloneSince = Date.now();
  #patience = ALONE_FOR;
  #beatAt = Date.now();
  #metAt = Date.now(); // when a relay was there last
  #beat = setInterval(() => this.#check(), BEAT);
  #fallback = null;
  #trystero = null;

  constructor({ code, role, onJoin, onLeave, onText, onStatus }) {
    Object.assign(this, { code, role, onJoin, onLeave, onText, onStatus });
    this.links = []; // the newest last
    this.status = { hostHere: role === 'host', offline: !navigator.onLine, outdated: null, unreachable: false };
    this.closed = false;
    current?.close();
    current = this;

    const { signal } = this.#stop;
    const goodbye = () => this.#leave(); // should the page live on, #check() enters again
    addEventListener('pagehide', goodbye, { signal });
    addEventListener('beforeunload', goodbye, { signal }); // Trystero leaves here, even if the link only opened an app
    addEventListener('offline', () => this.#tell({ offline: true }), { signal });
    addEventListener('online', () => { this.#tell({ offline: false }); this.#renew(); }, { signal });
    document.addEventListener('visibilitychange', () => this.#check(), { signal });

    queueMicrotask(() => { if (!this.closed) this.onStatus(this.status); });
    this.#renewing = true;
    this.#enter().finally(() => { this.#renewing = false; });
  }

  /** For someone who can't wait: starts over now, unless the host is there or the last start may still lead to them. */
  retry() {
    if (!this.status.hostHere && Date.now() - this.#enteredAt > ALONE_FOR) this.#renew();
  }

  /**
   * A guest found out that this is not the host. The connection stays, but without a word, as between two guests.
   * `outdated`: it may be the host, with an older version of the page, which can't show it.
   */
  refuse(link, { outdated }) {
    this.#gone(link);
    if (outdated) this.#tell({ outdated: 'friend' });
  }

  /** Leaves the table. What was sent before still goes out. */
  close() {
    if (this.closed) return;
    this.closed = true;
    if (current === this) current = null;
    clearInterval(this.#beat);
    this.#stop.abort();
    this.#leave();
  }

  #tell(change) {
    if (Object.entries(change).every(([key, value]) => this.status[key] === value)) return;
    this.status = { ...this.status, ...change };
    if (!this.closed) this.onStatus(this.status);
  }

  #check() {
    const now = Date.now();
    const slept = now - this.#beatAt > SLEPT;
    this.#beatAt = now;
    for (const link of [...this.links]) if (link.broken) this.#gone(link); // the browser doesn't always say so
    if (slept || this.#relays.some(isOpen)) this.#metAt = now;
    this.#tell({ unreachable: now - this.#metAt > UNREACHABLE_AFTER });
    if (this.#renewing) return;
    const alone = !this.status.hostHere && now - this.#aloneSince > this.#patience;
    if (slept) this.#patience = ALONE_FOR;
    else if (alone) this.#patience = Math.min(this.#patience * 2, ALONE_AT_MOST);
    if (slept || alone || this.#rooms.length === 0) this.#renew();
  }

  /** Leaves and enters again, over new connections. */
  async #renew() {
    if (this.#renewing || this.closed) return;
    this.#renewing = true;
    await wait(this.#enteredAt + NOT_SOONER - Date.now());
    if (!this.closed) {
      this.#leave({ relays: true });
      await this.#enter();
    }
    this.#renewing = false;
  }

  async #enter() {
    await leaving;
    globalThis.WebSocket = RelaySocket; // Trystero takes it from there
    let trystero;
    try {
      trystero = await import('./vendor/trystero/trystero.js');
    } catch { /* no network yet: #check() tries again */ }
    if (this.closed) return;
    this.#enteredAt = Date.now();
    this.#aloneSince = Date.now();
    if (!trystero) return;
    this.#trystero = trystero;
    this.#join(trystero.joinNostr, RELAYS);
    if (FALLBACK.length === 0) return;
    // The host is on both, for guests who only get through to one of them.
    this.#fallback = setTimeout(() => {
      if (this.role === 'host' || this.links.length === 0) this.#join(trystero.joinTorrent, FALLBACK);
    }, FALLBACK_AFTER);
  }

  #join(joinRoom, urls) {
    const links = new Map();
    const greetings = new Map(); // what a page said about itself
    const config = {
      appId: APP,
      // So what the pages tell each other to connect is not in plain sight at the relays. It is no secret from them either:
      // there are so few codes that a relay can try them all, and then it knows as much as somebody who was given the code.
      password: this.code,
      relayConfig: { urls, warnOnRelayFailure: false },
      rtcConfig: { iceServers: ICE_SERVERS },
      ...(this.role === 'host' && { maxReceiveBytes: LARGEST_MESSAGE + FRAME }),
    };
    const room = joinRoom(config, this.code, {
      handshakeTimeoutMs: GREETING_WITHIN,
      onPeerHandshake: async (id, send, receive) => {
        // Refused by silence: after a clear no, Trystero asks again at once, for ever.
        if (this.role === 'host' && this.#connected >= MAX_PEERS) return new Promise(() => {});
        await send({ app: APP, role: this.role, protocol: PROTOCOL });
        const { data } = await receive();
        if (data?.app !== APP || !Number.isInteger(data.protocol)) throw new Error('This is not Rumi');
        greetings.set(id, data);
      },
    });
    const action = room.makeAction('text');
    action.onMessage = (text, { peerId }) => {
      const link = links.get(peerId);
      if (link && typeof text === 'string') this.onText(link, text);
    };
    room.onPeerJoin = (id) => {
      const { role, protocol } = greetings.get(id);
      greetings.delete(id);
      if (links.has(id)) this.#gone(links.get(id)); // connected anew, and what was on its way over the old one is lost
      // Two guests, or two hosts, stay connected without a word. To refuse them would only make them try again.
      if (role !== (this.role === 'host' ? 'guest' : 'host')) return;
      if (protocol !== PROTOCOL) {
        const me = protocol > PROTOCOL || this.status.outdated === 'me';
        this.#tell({ outdated: me ? 'me' : 'friend' });
        return;
      }
      const link = new Link(id, room.getPeers()[id], action, this.role);
      links.set(id, link);
      this.links.push(link);
      this.#patience = ALONE_FOR;
      if (this.role === 'guest') this.#tell({ hostHere: true, outdated: null });
      this.onJoin(link);
    };
    room.onPeerLeave = (id) => { if (links.has(id)) this.#gone(links.get(id)); };
    this.#rooms.push({ room, links });
  }

  /** The lines to the relays and trackers. */
  get #relays() {
    if (!this.#trystero) return [];
    const { nostrSockets, torrentSockets } = this.#trystero;
    return [nostrSockets(), torrentSockets()].flatMap(Object.values);
  }

  get #connected() {
    return this.#rooms.reduce((sum, { room }) => sum + Object.keys(room.getPeers()).length, 0);
  }

  #gone(link) {
    if (!link.up) return;
    link.up = false;
    this.links = this.links.filter((other) => other !== link);
    for (const { links } of this.#rooms) if (links.get(link.id) === link) links.delete(link.id);
    if (this.role === 'guest' && this.links.length === 0) {
      this.#aloneSince = Date.now();
      this.#tell({ hostHere: false });
    }
    this.onLeave(link);
  }

  /** Says goodbye and closes every connection. `relays` closes those to the relays too: Trystero opens them again. */
  #leave(options) {
    leaving = Promise.allSettled([leaving, this.#sayGoodbye(options)]);
  }

  async #sayGoodbye({ relays = false } = {}) {
    clearTimeout(this.#fallback);
    const rooms = this.#rooms;
    this.#rooms = [];
    for (const { room } of rooms) room.onPeerJoin = null;
    await Promise.race([Promise.all(this.links.map((link) => link.sent)), wait(LAST_WORDS)]);
    for (const link of this.links) this.#gone(link);
    await Promise.all(rooms.map(async ({ room }) => {
      const connections = Object.values(room.getPeers());
      await room.leave();
      for (const connection of connections) connection.close(); // Trystero keeps them for the next time, dead or not
    }));
    if (relays) for (const socket of this.#relays) socket.close();
  }
}
