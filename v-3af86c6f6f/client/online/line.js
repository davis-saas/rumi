// A line to a Nostr relay, and the notes that go over it. A relay is a noticeboard: whoever asks for a topic gets what is
// written under it from then on. For the way round (detour.js) and the list of open tables (open-tables.js).

import { RelaySocket } from './relay.js';

const KIND = 27_862; // relays pass these on and don't keep them
const OPENS_WITHIN = 8000; // ms, as everything below
const SILENT_FOR = 10_000; // a relay that says nothing to what it is given is not there any more
const ASKS_AFTER = 30_000; // without a word from it: a line can be dead without anybody noticing
const RESTS = 60_000; // one that ends the conversation
const PAUSES = 10_000; // one that refuses a note, mostly because there were too many. Less than DEAD, should all of them do so
const AGAIN = [1000, 2000, 4000, 8000, 15_000, 30_000]; // to a relay that hung up

export const encode = (text) => new TextEncoder().encode(text);
export const hex = (bytes) => Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
export const hash = async (text) => new Uint8Array(await crypto.subtle.digest('SHA-256', encode(text)));
const fromHex = (text) => Uint8Array.from(text.match(/../g), (byte) => parseInt(byte, 16));

const idOf = ({ pubkey, created_at, kind, tags, content }) => hash(JSON.stringify([0, pubkey, created_at, kind, tags, content]));

/** What relays take: `content` under `topic`, signed with the keys of `signer`, which schnorr.keygen() made. */
export async function signNote({ schnorr, signer, topic, content }) {
  const note = {
    kind: KIND, tags: [['x', topic]], created_at: Math.floor(Date.now() / 1000), content, pubkey: hex(signer.publicKey),
  };
  const id = await idOf(note);
  const sig = hex(await schnorr.signAsync(id, signer.secretKey));
  return JSON.stringify(['EVENT', { ...note, id: hex(id), sig }]);
}

/** Whether `note` is as the owner of its `pubkey` signed it. Relays should have checked that, but anybody can run one. */
export async function signedBy(schnorr, note) {
  if (!/^[0-9a-f]{64}$/.test(note.pubkey) || !/^[0-9a-f]{128}$/.test(note.sig)) return false;
  return schnorr.verifyAsync(fromHex(note.sig), await idOf(note), fromHex(note.pubkey));
}

/** What was sent before still goes out. A socket that still opens is left to do so first, or the browser complains. */
function hangUp(socket) {
  if (socket?.readyState === WebSocket.CONNECTING) socket.onopen = () => socket.close();
  else socket?.close();
}

/**
 * A line to one relay, which comes back by itself until close(). `onNote(content, line, note)` gets what is written under
 * `topics`, and `onOpen(line)` tells that it has asked for them.
 */
export class Line {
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
    else if (type === 'EVENT' && typeof what?.content === 'string') this.onNote(what.content, this, what);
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
