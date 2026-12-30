// A line to a Nostr relay for Trystero, which asks every relay only for what is written from now on. "Now" comes from the
// clock of the device that asks, and "written" from the clock of the friend's: if one of them was wrong by some seconds,
// the relay held back what they said to each other, and they never met.
//
// So this asks for the last hours as well. Relays send what they have kept of those before they say "EOSE". That is left
// out here: an old offer to connect would only be in the way of the next one.

const CLOCKS_DIFFER = 2 * 60 * 60; // by this much at most, in seconds: some clocks are an hour off all summer
const KEPT_WITHIN = 3000; // ms. Should a relay never say "EOSE", what it sends counts from then on

const read = (text) => {
  try {
    const message = JSON.parse(text);
    return Array.isArray(message) ? message : []; // trackers talk in objects, and nothing changes for them
  } catch {
    return [];
  }
};

export class RelaySocket extends WebSocket {
  #kept = new Set(); // the questions for which the relay still sends what it has kept

  constructor(...address) {
    super(...address);
    this.addEventListener('message', (event) => { // added first, so it comes before Trystero's
      const [type, id] = read(event.data);
      if (type === 'EOSE') this.#kept.delete(id);
      if (type === 'EVENT' && this.#kept.has(id)) event.stopImmediatePropagation();
    });
  }

  send(text) {
    const [type, id, filter] = read(text);
    if (type !== 'REQ' || !filter?.since) return super.send(text);
    this.#kept.add(id);
    setTimeout(() => this.#kept.delete(id), KEPT_WITHIN);
    return super.send(JSON.stringify([type, id, { ...filter, since: filter.since - CLOCKS_DIFFER }]));
  }
}
