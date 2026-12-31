// How a guest who comes back knows the host from a stranger. Whoever has the code can say "I am the host" to everyone at
// the table, and the first thing a returning guest says is the secret of their seat: with that the stranger would have
// their tiles.
//
// The host knows the secrets of all seats, and shows it without giving one away: he signs the connection itself with each
// of them. Every connection has a fingerprint at both ends that the browsers check. So a stranger can't pass on what the
// real host signed for him: between him and the guest there is another connection.

const bytes = (text) => new TextEncoder().encode(text);
/** All of them, as a second one could hide the real one. */
const fingerprints = ({ sdp }) => [...new Set(sdp.toUpperCase().match(/^A=FINGERPRINT:.*$/gm))].sort().join();

/** The same text at both ends of a connection, and nowhere else. `role` is that of this page, 'host' or 'guest'. Null if it can't be told. */
export function channelOf({ localDescription, remoteDescription }, role) {
  const [mine, theirs] = [localDescription, remoteDescription].map((end) => end && fingerprints(end));
  if (!mine || !theirs) return null;
  return role === 'host' ? `${mine} ${theirs}` : `${theirs} ${mine}`;
}

/** What only somebody who knows `secret` can say about this channel. */
export async function proofOf(secret, channel) {
  if (!channel) throw new Error('A connection without fingerprints proves nothing');
  const key = await crypto.subtle.importKey('raw', bytes(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const signed = await crypto.subtle.sign('HMAC', key, bytes(`Rumi, from the host: ${channel}`));
  return btoa(String.fromCharCode(...new Uint8Array(signed)));
}
