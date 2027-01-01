// How players find each other online. Whatever the owner may want to change about it is here.
//
// STUN servers tell a browser its own address on the internet, which its friends need to connect to it.
//
// Some mobile, school and office networks let no two browsers connect. Then the game goes over the relays below: see
// detour.js. A TURN server would do the same a little faster. None is free without an account, so there is none here. To add
// one, from Cloudflare or Metered for example, fill in what they give you:
//
//   const TURN = [{ urls: ['turn:turn.example.com:80', 'turns:turn.example.com:443?transport=tcp'], username: '...', credential: '...' }]
//
// Everyone can read this file, so take an account made for that: with a limit, and a password that can be changed.

const STUN = ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302', 'stun:stun.cloudflare.com:3478'];
const TURN = [];

// Public places where the browsers of one table find each other. They see internet addresses and that somebody looks for a
// table. Of the game they see nothing, or only locked messages if the browsers can't connect. Whoever runs one, or reads
// along on a relay, can also find out the code, as there are only 160,000 of them, and sit down with it like a friend. A table
// that its host opened to everyone is announced there, with its code and the name of the host: see open-tables.js.
// Everyone needs the same places: after a change, a new page finds one that was loaded before it only through those that
// stayed. All of these worked every time on 28 December 2026 (three or four tries each). On 31 December all relays but
// nostrmap, which takes 30 messages a minute, passed on 60 messages of up to 12 KB in 18 seconds without losing one.
const NOSTR = ['wss://relay.degmods.com', 'wss://relay-dev.gulugulu.moe', 'wss://nostr.rblb.it', 'wss://relay.grigic.org', 'wss://relay.nostrmap.net', 'wss://relay.piazza.today'];
const TRACKERS = ['wss://open.ftorrent.com', 'wss://tracker.webtorrent.dev', 'wss://tracker.openwebtorrent.com'];

/** On this computer, ?relay=ws://127.0.0.1:PORT makes that the only outside help there is. For the tests. */
function testRelay({ hostname, search } = {}) {
  if (!['localhost', '127.0.0.1', '[::1]'].includes(hostname)) return null;
  const relay = new URLSearchParams(search).get('relay');
  return /^ws:\/\/127\.0\.0\.1:\d+$/.test(relay) ? relay : null;
}
const relay = testRelay(globalThis.location);

export const ICE_SERVERS = relay ? [] : [...STUN.map((urls) => ({ urls })), ...TURN];
export const RELAYS = relay ? [relay] : NOSTR;
export const FALLBACK = relay ? [] : TRACKERS; // asked as well if the relays didn't help at once

/** Only pages with the same one can find each other. */
export const APP = 'rumi-table-v1';
/** Goes up when the messages between pages change, or the rules of the game. Pages with different numbers tell their players to load the page again. */
export const PROTOCOL = 2;

export const MAX_PEERS = 12; // six players, and their old connections that nobody has noticed the end of
export const LARGEST_MESSAGE = 16 * 1024; // what the host takes. A guest never has more to say.

// All in milliseconds
export const FALLBACK_AFTER = 5000;
export const ROUND_AFTER = 2000; // a guest without the host tries the way round as well, ...
export const HEAD_START = 2500; // ... and when the host has answered there, a direct connection still gets this long
export const GREETING_WITHIN = 8000;
export const UNREACHABLE_AFTER = 15_000; // no line to any of the places above for so long: friends can't find the table
export const SLEPT = 10_000; // a page that stood still for this long has lost its connections
export const ALONE_FOR = 15_000; // a guest without a host starts over after this, then after twice as long, ...
export const ALONE_AT_MOST = 60_000; // ... up to this
export const NOT_SOONER = 5000; // between two starts
