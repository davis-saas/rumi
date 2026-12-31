// The way round, for pages that find each other but can't connect: many mobile networks, and some in offices and schools,
// let no two browsers talk directly. Then the relays where they found each other also pass on what they say.
//
// A relay is a noticeboard: whoever asks for a topic gets what is written under it. The host reads a topic that follows from
// the code. A guest reads another one like that, and one of their own with a random name.
//
//   h   the host is here:  so guests call at once, also those who had a link to the page before it was loaded again
//   c   a guest calls:     the name of their topic and a public key. Again and again, until somebody answers.
//   a   the host answers:  with a public key made for this guest. Both now have the same secret, and nobody else does.
//   d   what they say:     numbered, locked with that secret, and sent again until the other side has confirmed it.
//   u   the host doesn't know who said something, because the page was loaded again.
//
// All but d are locked with the code. That stops nobody who tries out all codes, but such a reader still can't read what the
// others say. Who the host really is, a guest who comes back finds out as over a direct connection: see proof.js.

import { MessageBucket } from '../../table/limits.js';
import { RelaySocket } from './relay.js';

const KIND = 27_862; // relays pass these on and don't keep them
const TELL = 3; // relays that get each message. When something is lost, all of them do.
const TELL_MANY = 2; // the same for a page that has more than two others on this way
const OPENS_WITHIN = 8000; // ms, as everything below
const SILENT_FOR = 10_000; // a relay that says nothing to what it is given is not there any more
const ASKS_AFTER = 30_000; // without a word from it: a line can be dead without anybody noticing
const RESTS = 60_000; // one that ends the conversation
const PAUSES = 10_000; // one that refuses a note, mostly because there were too many. Less than DEAD, should all of them do so
const AGAIN = [1000, 2000, 4000, 8000, 15_000, 30_000]; // to a relay that hung up
const CALLS = [2000, 2000, 3000, 5000, 8000]; // between the calls of a guest, then always the last
const WAITING = 24; // guests who got an answer and have said nothing yet, at most
const WAITS_FOR = 30_000;

const GAP = 200; // between two packets of one side, so that no relay gets too many
const CONFIRMS = 250; // after which a message is confirmed, unless there is something to say anyway
const LOST_AFTER = 1500; // without a word that it came, then twice as long, ...
const LOST_AT_MOST = 6000; // ... up to this
const BEAT = 10_000; // something is sent at least this often
const DEAD = 25_000; // nothing heard for so long: gone
const FRESH = 15_000; // more than a beat, and what it takes to arrive
const DOUBT = 1500; // and for so long if there is a sign of that
const SURE_FOR = 5000; // after a sign of that turned out to be wrong
const PACKET = 24 * 1024; // letters of text in one, at most, if it isn't a single message
const AHEAD = 64; // messages kept that came before one that is still missing

const encode = (text) => new TextEncoder().encode(text);
const hex = (bytes) => Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
const random = (length) => crypto.getRandomValues(new Uint8Array(length));
const hash = async (text) => new Uint8Array(await crypto.subtle.digest('SHA-256', encode(text)));

function toText(bytes) {
  let text = '';
  for (let i = 0; i < bytes.length; i += 8192) text += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(text);
}
const toBytes = (text) => Uint8Array.from(atob(text), (letter) => letter.charCodeAt(0));

const keyFrom = (bytes) => crypto.subtle.importKey('raw', bytes, 'AES-GCM', false, ['encrypt', 'decrypt']);

/** `nonce`: twelve bytes that this key has never been used with. */
async function lock(key, nonce, value, about) {
  const locked = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce, additionalData: encode(about) }, key, encode(JSON.stringify(value)));
  const bytes = new Uint8Array(nonce.length + locked.byteLength);
  bytes.set(nonce);
  bytes.set(new Uint8Array(locked), nonce.length);
  return toText(bytes);
}

/** Null for anything that wasn't locked with this key. */
async function unlock(key, text, about) {
  try {
    const bytes = toBytes(text);
    const open = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: bytes.subarray(0, 12), additionalData: encode(about) }, key, bytes.subarray(12));
    return { nonce: hex(bytes.subarray(0, 12)), value: JSON.parse(new TextDecoder().decode(open)) };
  } catch {
    return null;
  }
}

const newKeys = () => crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits']);
const publicOf = async ({ publicKey }) => toText(new Uint8Array(await crypto.subtle.exportKey('raw', publicKey)));

/** One key for each direction, from the own pair and the public key of the other side. Throws if that isn't one. */
async function secretsOf({ privateKey }, theirs, channel) {
  const other = await crypto.subtle.importKey('raw', toBytes(theirs), { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const shared = await crypto.subtle.deriveBits({ name: 'ECDH', public: other }, privateKey, 256);
  const base = await crypto.subtle.importKey('raw', shared, 'HKDF', false, ['deriveBits']);
  const [fromHost, fromGuest] = await Promise.all(['host', 'guest'].map(async (role) => keyFrom(await crypto.subtle.deriveBits(
    { name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(32), info: encode(`${channel} from ${role}`) }, base, 256))));
  return { fromHost, fromGuest };
}

/** What was sent before still goes out. A socket that still opens is left to do so first, or the browser complains. */
function hangUp(socket) {
  if (socket?.readyState === WebSocket.CONNECTING) socket.onopen = () => socket.close();
  else socket?.close();
}

/**
 * A line to one relay, which comes back by itself until close(). `onNote(content, line)` gets what is written under `topics`,
 * and `onOpen(line)` tells that it has asked for them.
 */
class Line {
  #socket = null;
  #timer = null;
  #tries = 0;
  #silentSince = 0;
  #heardAt = 0;
  #restsUntil = 0;
  #closed = false;
  sent = 0; // how much this relay was given

  constructor({ url, topics, onNote, onOpen }) {
    Object.assign(this, { url, topics, onNote, onOpen });
    this.#connect();
  }

  get open() { return this.#socket?.readyState === WebSocket.OPEN; }
  get free() { return this.open && Date.now() >= this.#restsUntil; }

  send(text) {
    this.sent++;
    this.#socket.send(text);
    this.#silentSince ||= Date.now();
  }

  check() {
    const now = Date.now();
    if (this.#silentSince && now - this.#silentSince > SILENT_FOR) this.#lost();
    else if (this.open && !this.#silentSince && now - this.#heardAt > ASKS_AFTER) this.#ask();
  }

  /** Other topics from now on. */
  read(topics) {
    this.topics = topics;
    if (this.open) this.#ask();
  }

  close() {
    this.#closed = true;
    clearTimeout(this.#timer);
    hangUp(this.#socket);
  }

  #connect() {
    const socket = new RelaySocket(this.url);
    this.#socket = socket;
    this.#silentSince = 0;
    this.#timer = setTimeout(() => this.#lost(), OPENS_WITHIN);
    socket.onopen = () => {
      clearTimeout(this.#timer);
      if (socket !== this.#socket) return;
      this.#heardAt = Date.now();
      this.#ask();
      this.onOpen(this);
    };
    socket.onmessage = ({ data }) => { if (socket === this.#socket) this.#hear(data); };
    socket.onclose = () => { if (socket === this.#socket) this.#lost(); };
  }

  #ask() {
    this.send(JSON.stringify(['REQ', 'rumi', { kinds: [KIND], '#x': this.topics, since: Math.floor(Date.now() / 1000) }]));
  }

  #hear(data) {
    this.#silentSince = 0;
    this.#heardAt = Date.now();
    let message;
    try { message = JSON.parse(data); } catch { return; }
    if (!Array.isArray(message)) return;
    const [type, , what, why] = message;
    if (type === 'EOSE') this.#tries = 0;
    else if (type === 'EVENT' && typeof what?.content === 'string') this.onNote(what.content, this);
    else if (type === 'OK' && what === false && !/^duplicate/.test(why)) this.#restsUntil = Date.now() + PAUSES;
    else if (type === 'CLOSED') this.#lost(RESTS);
  }

  #lost(wait = AGAIN[Math.min(this.#tries++, AGAIN.length - 1)]) {
    clearTimeout(this.#timer);
    const old = this.#socket;
    this.#socket = null;
    this.#silentSince = 0; // or check() would put off the next try for ever
    hangUp(old);
    if (!this.#closed) this.#timer = setTimeout(() => this.#connect(), wait);
  }
}

/** One conversation, from its beginning to its end. To peers.js it is a Link like that of a direct connection. */
class DetourLink {
  #post;
  #mine; // the key for what this side says
  #theirs;
  #onText;
  #onEnd;
  #largest;

  #packets = 0; // every packet has a number of its own, so that nothing is ever locked twice in the same way
  #before = ''; // packets up to this one count as seen too
  #seen = new Set(); // packets that came. Most come over several relays.
  #near = []; // the relays over which the other side was heard, the quickest first

  #out = []; // { number, text }: what the other side hasn't confirmed
  #numbered = 0; // the number of the last message
  #told = 0; // that of the last one that was sent
  #had = 0; // that of the last one from the other side, without a hole before it
  #early = new Map(); // what came after a hole

  #sentAt = 0;
  #heardAt = Date.now();
  #confirmAt = Infinity;
  #lostAt = Infinity;
  #patience = LOST_AFTER;
  #doubtSince = 0;
  #sureUntil = 0;
  #timer = null;
  #taking = Promise.resolve();
  #sending = Promise.resolve();

  constructor({ id, channel, mine, theirs, post, onText, onEnd, largest = Infinity }) {
    this.id = id;
    this.channel = channel;
    this.#mine = mine;
    this.#theirs = theirs;
    this.#post = post;
    this.#onText = onText;
    this.#onEnd = onEnd;
    this.#largest = largest;
    this.round = true; // the long way, for whoever has a choice
    this.up = true;
    this.unsent = 0;
    this.#look();
  }

  get broken() { return !this.up; }

  /** Whether the other side was heard just now. */
  get fresh() { return this.up && Date.now() - this.#heardAt < FRESH; }

  send(text) {
    if (!this.up) return;
    this.#out.push({ number: ++this.#numbered, text });
    this.unsent += text.length;
    queueMicrotask(this.#look); // more may follow at once
  }

  /** When all of it has gone out. That is no longer than a moment, whatever GAP says. */
  get sent() {
    while (this.up && this.#told < this.#numbered) this.#say();
    return this.#sending;
  }

  /** Hangs up. What wasn't confirmed goes along. */
  drop() {
    if (!this.up) return;
    this.#say({ first: this.#out[0]?.number, everywhere: true, last: true });
    this.end();
  }

  /** Without a word to the other side. `refused`: this isn't the host, so don't ask again. */
  end({ refused = false } = {}) {
    clearTimeout(this.#timer);
    if (!this.up) return;
    this.up = false;
    this.#onEnd(this, refused);
  }

  /** There is a sign that the other side is gone. If so, that shows soon. */
  doubt() {
    if (this.#doubtSince || Date.now() < this.#sureUntil) return;
    this.#doubtSince = Date.now();
    this.#look();
  }

  /** A packet came over `line`. */
  take(text, line) {
    this.#taking = this.#taking.then(async () => {
      const packet = await unlock(this.#theirs, text, this.id);
      if (packet && this.up) this.#read(packet, line);
    }).catch((error) => { console.error(error); this.end(); });
  }

  #read({ nonce, value }, line) {
    if (nonce <= this.#before) return;
    if (this.#seen.has(nonce)) {
      if (!this.#near.includes(line)) this.#near.push(line);
      return;
    }
    this.#seen.add(nonce);
    if (this.#seen.size > 200) {
      const [oldest] = this.#seen;
      this.#seen.delete(oldest);
      if (oldest > this.#before) this.#before = oldest;
    }
    this.#heardAt = Date.now(); // only by what is new: everybody at the relay can say an old packet again
    if (this.#doubtSince) this.#sureUntil = Date.now() + SURE_FOR;
    this.#doubtSince = 0;
    this.#near = [line, ...this.#near.filter((other) => other !== line)];

    const { first, texts, had, asks, last } = value;
    if (!Array.isArray(texts) || !Number.isInteger(first) || texts.some((message) => typeof message !== 'string' || message.length > this.#largest)) return this.end();
    this.#confirmed(had);
    texts.forEach((message, i) => {
      const number = first + i;
      if (number > this.#had && number <= this.#had + AHEAD) this.#early.set(number, message);
    });
    if (texts.length > 0) this.#confirmAt = Math.min(this.#confirmAt, Date.now() + CONFIRMS);
    if (asks) this.#confirmAt = 0;
    while (this.up && this.#early.has(this.#had + 1)) {
      const message = this.#early.get(++this.#had);
      this.#early.delete(this.#had);
      this.#onText(this, message);
    }
    if (last) this.end();
    return this.#look();
  }

  #confirmed(had) {
    let news = false;
    while (this.#out[0]?.number <= Math.min(had, this.#told)) {
      this.unsent -= this.#out.shift().text.length;
      news = true;
    }
    if (!news) return;
    this.#patience = LOST_AFTER;
    this.#lostAt = this.#out.length > 0 ? Date.now() + this.#patience : Infinity;
  }

  /**
   * Does what is due, and comes back when the next thing is. Also after everything that is heard: in a hidden page a timer
   * can take a minute, and what comes in doesn't.
   */
  #look = () => {
    clearTimeout(this.#timer);
    if (!this.up) return;
    const now = Date.now();
    this.#sentAt = Math.min(this.#sentAt, now); // or nothing would be sent for as long as the clock of this device was set back
    if (now - this.#heardAt > DEAD || (this.#doubtSince && now - this.#doubtSince > DOUBT)) return void this.end();

    const gap = globalThis.document?.hidden ? 0 : GAP;
    const due = () => {
      const wanted = [this.#sentAt + BEAT, this.#confirmAt, this.#lostAt];
      if (this.#told < this.#numbered) wanted.push(0);
      if (this.#doubtSince) wanted.push(this.#sentAt < this.#doubtSince ? 0 : this.#sentAt + DOUBT / 3);
      return Math.max(Math.min(...wanted), this.#sentAt + gap);
    };
    if (due() <= now) {
      const lost = this.#lostAt <= now;
      if (lost) this.#patience = Math.min(this.#patience * 2, LOST_AT_MOST);
      this.#say({ first: lost ? this.#out[0].number : undefined, everywhere: lost || this.#doubtSince > 0 });
    }
    const ends = this.#doubtSince ? this.#doubtSince + DOUBT : this.#heardAt + DEAD;
    this.#timer = setTimeout(this.#look, Math.max(20, Math.min(due(), ends + 1) - Date.now()));
  };

  /** Sends a packet with the messages from number `first` on, by default those that were never sent. */
  #say({ first = this.#told + 1, everywhere = false, last = false } = {}) {
    const texts = [];
    let size = 0;
    for (const { number, text } of this.#out) {
      if (number < first) continue;
      size += text.length;
      if (texts.length > 0 && size > PACKET) break;
      texts.push(text);
    }
    const now = Date.now();
    this.#sentAt = now;
    this.#confirmAt = Infinity;
    if (texts.length > 0) {
      this.#told = Math.max(this.#told, first + texts.length - 1);
      if (first <= this.#out[0].number) this.#lostAt = now + this.#patience; // what is new doesn't put that off
    }
    const packet = { first, texts, had: this.#had, asks: this.#doubtSince > 0, last };
    const nonce = new Uint8Array(12);
    new DataView(nonce.buffer).setUint32(8, ++this.#packets);
    const lines = everywhere ? [] : this.#near;
    // One after the other, so that they also arrive like that.
    this.#sending = this.#sending
      .then(async () => this.#post(`d${this.id} ${await lock(this.#mine, nonce, packet, this.id)}`, lines))
      .catch((error) => console.error(error));
  }
}

/**
 * The way round to table `code`, for its 'host' or a 'guest', until close().
 *
 *   relays, schnorr   their addresses, and what signs a note for them
 *   protocol          this page's number. onOther(protocol) tells that of a page with another one.
 *   largest           the longest message this page takes
 *   seeks()           for a guest: whether they still need a way to the host
 *   headStart()       for a guest: how long a direct connection still gets once the host has answered here, in ms
 *   isFull()          for the host: whether nobody else can come
 *   onLink(link), onText(link, text), onEnd(link)
 */
export class Detour {
  #lines = [];
  #links = new Map(); // id -> DetourLink
  #answered = new Map(); // for the host: a guest's topic -> what they were answered
  #over = new Set(); // for a guest: ids of answers that were taken up, also if that link is gone
  #strangers = new Map(); // for the host: ids nobody here knows -> when they were told
  #codeKey = null;
  #hostTopic = null; // what the host reads, ...
  #guestTopic = null; // ... and what all guests do
  #page = null; // the host's page: this one, or for a guest the one that said last that it is here
  #me = null; // for a guest: { topic, keys, key }
  #calls = 0;
  #callAt = 0;
  #beat = null;
  // Strangers can make a page say these. One for each, so that what makes it say one doesn't use up the others.
  #buckets = Object.fromEntries(['c', 'a', 'u'].map((kind) => [kind, new MessageBucket({ size: 20, perSecond: 1, now: Date.now })]));
  #closed = false;

  constructor(options) {
    Object.assign(this, options);
    this.#start().catch((error) => console.error(error));
  }

  /** Whether friends can be found here. */
  get open() { return this.#lines.some((line) => line.open); }

  get size() { return this.#links.size; }

  /** Hangs up on everyone. */
  async close() {
    this.#closed = true;
    clearInterval(this.#beat);
    const links = [...this.#links.values()];
    for (const link of links) link.drop();
    await Promise.all(links.map((link) => link.sent));
    for (const line of this.#lines) line.close();
  }

  async #start() {
    const [key, ...topics] = await Promise.all(['key', 'host', 'guests'].map((what) => hash(`rumi round, ${what} ${this.code}`)));
    this.#codeKey = await keyFrom(key);
    [this.#hostTopic, this.#guestTopic] = topics.map((topic) => hex(topic.subarray(0, 16)));
    this.signer = this.schnorr.keygen();
    if (this.role === 'guest') await this.#newMe();
    else this.#page = hex(random(8));
    if (this.#closed) return;
    this.#lines = this.relays.map((url) => new Line({
      url,
      topics: this.#topics,
      onNote: (content, line) => this.#hear(content, line),
      onOpen: (line) => { if (this.role === 'host') this.#present(line); },
    }));
    this.#beat = setInterval(() => this.#look(), 500);
  }

  get #topics() { return this.role === 'host' ? [this.#hostTopic] : [this.#me.topic, this.#guestTopic]; }

  #look() {
    const now = Date.now();
    for (const line of this.#lines) line.check();
    for (const [topic, { at }] of this.#answered) if (now - at > WAITS_FOR) this.#answered.delete(topic);
    if (this.role === 'guest' && now >= this.#callAt && this.seeks() && this.open) this.#call();
  }

  /** A guest who has lost the host calls under a new name: with the old one they would get the old answer. */
  async #newMe() {
    const keys = await newKeys();
    this.#me = { topic: hex(random(16)), keys, key: await publicOf(keys) };
    this.#over.clear();
    this.#calls = 0;
    this.#callAt = 0;
    for (const line of this.#lines) line.read(this.#topics);
  }

  #call() {
    this.#callAt = Date.now() + CALLS[Math.min(this.#calls++, CALLS.length - 1)];
    const { topic, key } = this.#me;
    this.#tell('c', this.#hostTopic, { protocol: this.protocol, topic, key });
  }

  /** Something locked with the code only. */
  async #tell(kind, topic, value) {
    if (this.#buckets[kind].take() !== 'ok') return;
    this.#send(await this.#noteOf(topic, kind, value));
  }

  async #noteOf(topic, kind, value) {
    return this.#note(topic, `${kind}${await lock(this.#codeKey, random(12), value, kind)}`);
  }

  /**
   * To some of the relays in `near` that take something, or else to all: to those that got the least so far, or a full
   * table would use up what the same few allow.
   */
  #send(note, near = []) {
    const free = this.#lines.filter((line) => line.free);
    const chosen = near.filter((line) => free.includes(line))
      .sort((a, b) => a.sent - b.sent)
      .slice(0, this.#links.size > 2 ? TELL_MANY : TELL);
    for (const line of chosen.length > 0 ? chosen : free) line.send(note);
  }

  /** What relays take, signed by nobody in particular. */
  async #note(topic, content) {
    const note = {
      kind: KIND, tags: [['x', topic]], created_at: Math.floor(Date.now() / 1000), content, pubkey: hex(this.signer.publicKey),
    };
    const id = await hash(JSON.stringify([0, note.pubkey, note.created_at, note.kind, note.tags, note.content]));
    const sig = hex(await this.schnorr.signAsync(id, this.signer.secretKey));
    return JSON.stringify(['EVENT', { ...note, id: hex(id), sig }]);
  }

  async #hear(content, line) {
    const kind = content[0];
    if (kind === 'd') return this.#data(content, line);
    if (!(this.role === 'host' ? ['c'] : ['h', 'a', 'u']).includes(kind)) return undefined;
    const value = (await unlock(this.#codeKey, content.slice(1), kind))?.value;
    if (!value || this.#closed) return undefined;
    try {
      if (kind === 'c') await this.#answer(value);
      else if (kind === 'a') await this.#take(value);
      else if (kind === 'u') this.#links.get(value.id)?.doubt();
      else this.#hostCame(value);
    } catch { /* not from a page of ours */ }
    return undefined;
  }

  /** The host is here, for whoever reads that relay. */
  async #present(line) {
    const note = await this.#noteOf(this.#guestTopic, 'h', { page: this.#page });
    if (line.open) line.send(note);
  }

  /** The host hears a call. The first packet that follows makes a link of it. */
  async #answer({ protocol, topic, key }) {
    if (!/^[0-9a-f]{32}$/.test(topic) || typeof key !== 'string' || !Number.isInteger(protocol)) return;
    if ([...this.#links.keys()].some((id) => id.startsWith(topic))) return; // a call that took its time
    if (protocol !== this.protocol) this.onOther(protocol);
    let answer = this.#answered.get(topic);
    if (!answer) {
      if (this.isFull() || this.#answered.size >= WAITING) return;
      answer = { at: Date.now(), key: null, link: null };
      this.#answered.set(topic, answer); // now, as the same call comes from every relay
      const keys = await newKeys();
      answer.key = await publicOf(keys);
      const id = this.#idOf(topic, answer.key);
      const channel = `round ${answer.key} ${key}`;
      answer.link = { id, channel, topic, secrets: await secretsOf(keys, key, channel) };
    } else if (!answer.link || Date.now() - answer.toldAt < 1000) {
      return;
    }
    answer.toldAt = Date.now();
    await this.#tell('a', topic, { protocol: this.protocol, key: answer.key, page: this.#page });
  }

  /** A guest hears that a host has opened the table, once from every relay. */
  #hostCame({ page }) {
    if (page === this.#page) return;
    this.#page = page;
    this.#callAt = 0;
    for (const link of this.#links.values()) link.doubt();
  }

  /** A guest hears an answer. Everybody who knows the code can give one, so there may be more than one. */
  async #take({ protocol, key, page }) {
    if (typeof key !== 'string' || !Number.isInteger(protocol)) return;
    if (protocol !== this.protocol) return this.onOther(protocol);
    const me = this.#me;
    const id = this.#idOf(me.topic, key);
    if (this.#over.has(id)) return;
    this.#over.add(id); // once is enough
    const channel = `round ${key} ${me.key}`;
    const { fromHost, fromGuest } = await secretsOf(me.keys, key, channel);
    await new Promise((resolve) => { setTimeout(resolve, this.headStart()); });
    if (this.#closed || me !== this.#me) return;
    if (!this.seeks()) return void this.#over.delete(id); // for the next time
    this.#page = page;
    this.#open({ id, channel, topic: this.#hostTopic, mine: fromGuest, theirs: fromHost });
  }

  #idOf(topic, hostKey) {
    return `${topic}${hostKey.replace(/[^a-z0-9]/gi, '').slice(-12)}`;
  }

  #open({ topic, ...link }) {
    const made = new DetourLink({
      ...link,
      largest: this.largest,
      post: async (content, near) => this.#send(await this.#note(topic, content), near),
      onText: this.onText,
      onEnd: (ended, refused) => this.#ended(ended, refused),
    });
    this.#links.set(made.id, made);
    this.onLink(made);
    return made;
  }

  #ended(link, refused) {
    this.#links.delete(link.id);
    this.onEnd(link);
    if (this.role === 'guest' && this.#links.size === 0 && !refused && !this.#closed) this.#newMe();
  }

  #data(content, line) {
    const [, id, text] = /^d(\w{32,44}) (.+)$/.exec(content) ?? [];
    if (!id) return undefined;
    const link = this.#links.get(id);
    if (link) return link.take(text, line);
    if (this.role === 'guest') return undefined;
    const topic = id.slice(0, 32);
    const waiting = this.#answered.get(topic);
    if (waiting?.link?.id === id) return this.#begin(topic, waiting.link, text, line);
    return this.#strange(id, topic);
  }

  async #begin(topic, { secrets, ...link }, text, line) {
    if (!(await unlock(secrets.fromGuest, text, link.id)) || this.#closed) return;
    if (this.#answered.delete(topic) && !this.isFull()) this.#open({ ...link, mine: secrets.fromHost, theirs: secrets.fromGuest });
    this.#links.get(link.id)?.take(text, line);
  }

  #strange(id, topic) {
    const now = Date.now();
    if (now - (this.#strangers.get(id) ?? 0) < 1000) return;
    if (this.#strangers.size > 50) this.#strangers.clear();
    this.#strangers.set(id, now);
    this.#tell('u', topic, { id });
  }
}
