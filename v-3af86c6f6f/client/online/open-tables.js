// The list of open tables on the start page. No server keeps one. A host who opens the table to everybody says so on the
// public relays, and every start page listens there:
//
//   ask                       a start page:  who is there? The hosts answer at once, to all start pages
//   { v, n, code, name, cup, players, playing }
//                             a host:  this table is open. Again when something changes, and every now and then. `n` counts up
//   { n, gone: true }         a host:  it isn't any more
//
// Everybody may read this, and everybody may write it. So a start page believes a note only if it is well formed, and one
// about a table that it has on the list only if the same page signed it: what it shows, nobody else can take away or change.
// Somebody can still put up a table that isn't there, where nobody answers, or be the first to tell a new page of one that
// is, under another name. The button says to the host that it is from the list, so a table that isn't open lets nobody in.

import { MAX_PLAYERS } from '../../shared/rules.js';
import { CODE_LETTERS, CUPS } from '../../shared/table.js';
import { MessageBucket } from '../../table/limits.js';
import { cleanName } from '../../table/names.js';
import { Line, hash, hex, signNote, signedBy } from './line.js';

const ASK = 'ask';
const SAYS_AGAIN = 20_000; // ms, as everything below. At least this often, so that one who is gone without a word is noticed
const GONE_AFTER = 75_000; // without a word. Browsers let a page in the background do something once a minute
const APART = 1500; // between two notes of one host
const ANSWERS = { size: 10, perSecond: 0.3 }; // and what somebody who asks on and on can make them say
const ASKS_AGAIN = 2500; // if nobody has answered yet
const NOBODY_AFTER = 3000; // then the list is empty
const NO_LINE_AFTER = 9000; // not one relay answers
const LOOKS = 1000;
const LONGEST = 400; // letters of a note
const MOST = 60; // tables that a page keeps in mind
const CHECKS = { size: 120, perSecond: 30 }; // signatures. Each takes some milliseconds

const CODE = new RegExp(`^[${CODE_LETTERS}]{4}$`);

let topics = null;
/** What the hosts write under, and what those who ask do. */
const topicsOf = () => (topics ??= Promise.all(['shown', 'asked'].map(async (what) => hex((await hash(`rumi open tables, ${what}`)).subarray(0, 16)))));

/** What signs the notes. It is large, and a network that is gone can keep it back for a while. */
async function loadSchnorr(isClosed) {
  while (!isClosed()) {
    try {
      return (await import('./vendor/trystero/trystero.js')).schnorr;
    } catch {
      await new Promise((again) => { setTimeout(again, 3000); });
    }
  }
  return null;
}

/** Lines to all relays under one topic, and a name to sign with. What a host and a start page have in common. */
class Board {
  #lines = [];
  #look = null;
  #signer = null;
  #schnorr = null;
  closed = false;

  /** `reads` and `writes`: 0 for the topic of the hosts, 1 for that of those who ask. */
  async open({ relays, reads, writes, onNote, onOpen, onLook }) {
    this.#look = setInterval(() => { // also while what signs is still being loaded
      for (const line of this.#lines) line.check();
      onLook();
    }, LOOKS);
    const [found, schnorr] = await Promise.all([topicsOf(), loadSchnorr(() => this.closed)]);
    if (this.closed) return;
    this.#schnorr = schnorr;
    this.#signer = schnorr.keygen();
    this.topic = found[writes];
    this.#lines = relays.map((url) => new Line({ url, topics: [found[reads]], onNote: (content, line, note) => onNote(note), onOpen }));
  }

  get ready() { return this.#signer !== null && !this.closed; }
  get connected() { return this.#lines.some((line) => line.open); }

  sign(content) { return signNote({ schnorr: this.#schnorr, signer: this.#signer, topic: this.topic, content }); }
  isSigned(note) { return signedBy(this.#schnorr, note); }

  tell(text) { for (const line of this.#lines) if (line.free) line.send(text); }

  /** What was told before still goes out. */
  close() {
    this.closed = true;
    clearInterval(this.#look);
    for (const line of this.#lines) line.close();
  }
}

/** A host's table on the list, from the first show() until close(). */
export class OpenTable {
  #board = new Board();
  #table = null; // as JSON, what the list should say
  #number = 0;
  #note = null; // the last one, signed
  #goodbye = null; // signed beforehand: a page that goes away has no time for it
  #saidAt = -Infinity;
  #timer = null; // the next one is due
  #saying = Promise.resolve();
  #asked = new Set(); // the same question comes from every relay
  #answers = new MessageBucket({ now: Date.now, ...ANSWERS });

  constructor({ relays, protocol }) {
    this.protocol = protocol;
    this.#board.open({
      relays,
      reads: 1,
      writes: 0,
      onNote: ({ id, content }) => { if (content === ASK) this.#wasAsked(id); },
      onOpen: (line) => { if (this.#note) line.send(this.#note); },
      onLook: () => { if (this.#quietFor() > SAYS_AGAIN) this.#say(); },
    }).then(() => this.#soon()).catch((error) => console.error(error));
  }

  /** `table`: { code, name, cup, players, playing }. Goes out if it is news. */
  show(table) {
    const text = JSON.stringify(table);
    if (text === this.#table) return;
    this.#table = text;
    this.#soon();
  }

  /** Takes the table off the list. Works at once, also in a page that is going away. */
  close() {
    if (this.#board.closed) return;
    clearTimeout(this.#timer);
    if (this.#goodbye) this.#board.tell(this.#goodbye);
    this.#board.close();
  }

  #wasAsked(id) {
    if (this.#asked.has(id)) return;
    if (this.#asked.size > 200) this.#asked.clear();
    this.#asked.add(id);
    if (this.#answers.take() === 'ok') this.#soon();
  }

  /** ms since the last note. Somebody may have set the clock back since then. */
  #quietFor() {
    this.#saidAt = Math.min(this.#saidAt, Date.now());
    return Date.now() - this.#saidAt;
  }

  /** Now, or as soon as the last one is long enough ago. */
  #soon() {
    if (this.#timer || !this.#board.ready) return;
    this.#timer = setTimeout(() => {
      this.#timer = null;
      this.#say();
    }, Math.max(0, APART - this.#quietFor()));
  }

  #say() {
    if (!this.#board.ready || !this.#table) return;
    this.#saidAt = Date.now();
    this.#saying = this.#saying.then(async () => {
      const n = ++this.#number;
      const note = await this.#board.sign(JSON.stringify({ v: this.protocol, n, ...JSON.parse(this.#table) }));
      const goodbye = await this.#board.sign(JSON.stringify({ n: n + 1, gone: true }));
      if (this.#board.closed) return;
      this.#note = note;
      this.#goodbye = goodbye;
      this.#board.tell(note);
    }).catch((error) => console.error(error));
  }
}

/** What a host's note says, or null if our own page would never write that. */
function read(content) {
  let said;
  try {
    said = JSON.parse(content);
  } catch {
    return null;
  }
  const { v, n, gone, code, name, cup, players, playing } = said ?? {};
  if (!Number.isSafeInteger(n) || n < 1) return null;
  if (gone === true) return { n, gone };
  const fits = Number.isInteger(v) && [code, name].every((value) => typeof value === 'string') && CODE.test(code) && cleanName(name) === name && CUPS.includes(cup)
    && Number.isInteger(players) && players >= 1 && players <= MAX_PLAYERS && typeof playing === 'boolean';
  return fits ? { v, n, table: { code, name, cup, players, playing } } : null;
}

/**
 * The list, as a start page shows it, until close(). onChange({ tables, status }) tells every change:
 *   tables   those with a free seat, as in OpenTable.show(). Waiting ones first, and otherwise whoever was there first
 *   status   'looking' at first, then 'there', or 'unreachable' as long as no relay answers
 */
export class OpenTables {
  #board = new Board();
  #hosts = new Map(); // who signed -> { v, n, table, heardAt }, the first to be heard first
  #gone = new Set(); // hosts who said so. A note that took its time doesn't bring them back
  #checks = new MessageBucket({ now: Date.now, strikesAllowed: Infinity, ...CHECKS });
  #since = Date.now();
  #metAt = null; // when a relay was there last
  #openedAt = null; // and the first time
  #again = false;
  #shown = '';
  #question = null; // the same for every relay, as long as it is new: then a host answers once

  constructor({ relays, protocol, onChange }) {
    Object.assign(this, { protocol, onChange });
    this.#board.open({
      relays,
      reads: 0,
      writes: 1,
      onNote: (note) => this.#hear(note).catch(() => { /* not from a page of ours */ }),
      onOpen: (line) => this.#ask(line),
      onLook: () => this.#look(),
    }).catch((error) => console.error(error));
  }

  close() { this.#board.close(); }

  /** One relay, or all of them. */
  async #ask(line) {
    this.#openedAt ??= Date.now();
    if (!this.#question || Date.now() - this.#question.at > ASKS_AGAIN) this.#question = { at: Date.now(), note: this.#board.sign(ASK) };
    const note = await this.#question.note;
    if (this.#board.closed) return;
    if (!line) this.#board.tell(note);
    else if (line.open) line.send(note);
  }

  async #hear(note) {
    const { pubkey, content } = note;
    if (content.length > LONGEST || this.#gone.has(pubkey)) return;
    const said = read(content);
    const isNews = () => said.n > (this.#hosts.get(pubkey)?.n ?? 0) && !this.#gone.has(pubkey);
    if (!said || !isNews()) return; // most come over several relays
    if (!said.gone && !this.#hosts.has(pubkey) && this.#hosts.size >= MOST) return;
    if (this.#checks.take() !== 'ok' || !(await this.#board.isSigned(note)) || this.#board.closed || !isNews()) return;
    if (said.gone) {
      this.#hosts.delete(pubkey);
      if (this.#gone.size > 500) this.#gone.clear();
      this.#gone.add(pubkey);
    } else {
      this.#hosts.set(pubkey, { ...said, heardAt: Date.now() }); // keeps its place in the order
    }
    this.#show();
  }

  #look() {
    const now = Date.now();
    if (this.#board.connected) this.#metAt = now;
    for (const [pubkey, host] of this.#hosts) {
      host.heardAt = Math.min(host.heardAt, now);
      if (now - host.heardAt > GONE_AFTER) this.#hosts.delete(pubkey);
    }
    if (this.#openedAt && !this.#again && now - this.#openedAt > ASKS_AGAIN) {
      this.#again = true;
      if (this.#hosts.size === 0) this.#ask();
    }
    this.#show();
  }

  get #status() {
    const now = Date.now();
    if (now - (this.#metAt ?? this.#since) > NO_LINE_AFTER) return 'unreachable';
    return this.#hosts.size > 0 || (this.#openedAt && now - this.#openedAt > NOBODY_AFTER) ? 'there' : 'looking';
  }

  #show() {
    const tables = [];
    for (const { v, table } of this.#hosts.values()) {
      if (v === this.protocol && table.players < MAX_PLAYERS && !tables.some(({ code }) => code === table.code)) tables.push(table);
    }
    tables.sort((a, b) => a.playing - b.playing);
    const list = { tables, status: this.#status };
    const text = JSON.stringify(list);
    if (text === this.#shown) return;
    this.#shown = text;
    this.onChange(list);
  }
}
