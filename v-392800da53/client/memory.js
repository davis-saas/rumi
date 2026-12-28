// What this browser remembers between visits. Storage can be missing or full; the game works without it.

const DAY = 24 * 60 * 60 * 1000;

function read(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(`rumi.${key}`)) ?? fallback;
  } catch {
    return fallback;
  }
}

function write(key, value) {
  try {
    localStorage.setItem(`rumi.${key}`, JSON.stringify(value));
  } catch { /* private mode or full */ }
}

function remove(key) {
  try {
    localStorage.removeItem(`rumi.${key}`);
  } catch { /* private mode */ }
}

export const memory = {
  name: () => read('name', ''),
  saveName: (name) => write('name', name),

  soundOn: () => read('sound', true),
  saveSound: (on) => write('sound', on),

  /**
   * Seats are kept per table, so a reload finds the right one even with two tables open: { token, hosting, hostName, at }.
   * With `hosting` the table itself is on this device, and without it there is no seat to go back to. A game against bots
   * has their `level` as well.
   */
  seats() {
    const held = Object.entries(read('seats', {}))
      .filter(([code, seat]) => (seat.hosting ? memory.table(code) !== null : Date.now() - seat.at < DAY));
    return Object.fromEntries(held);
  },
  saveSeat(code, seat) {
    write('seats', { ...memory.seats(), [code]: { ...seat, at: Date.now() } });
  },
  /**
   * Someone in another tab can have taken a seat at the same table since. Theirs has another token, and stays.
   * A table on this device that is gone already took its seat out of seats(), but not yet out of the storage.
   */
  forgetSeat(code, token) {
    const { [code]: seat, ...rest } = memory.seats();
    if (!token || !seat || seat.token === token) write('seats', rest);
  },
  lastSeat() {
    const [latest] = Object.entries(memory.seats()).sort((a, b) => b[1].at - a[1].at);
    return latest ? latest[0] : null;
  },

  /** The code of the game against bots that this tab is in, or null. Its address doesn't say so, and a reload has to find it. */
  gameHere() {
    try {
      return sessionStorage.getItem('rumi.game');
    } catch {
      return null;
    }
  },
  saveGameHere(code) {
    try {
      if (code) sessionStorage.setItem('rumi.game', code);
      else sessionStorage.removeItem('rumi.game');
    } catch { /* private mode */ }
  },

  /** A table that runs on this device, as room.save() gave it, or null. Nobody checked yet whether it is undamaged. */
  table(code) {
    const saved = read(`table.${code}`, null);
    return saved?.until > Date.now() ? saved.table ?? null : null;
  },
  saveTable: (code, table, until) => write(`table.${code}`, { until, table }),
  forgetTable: (code) => remove(`table.${code}`),
  /** Makes room: nobody came back to these in time. */
  sweepTables() {
    let codes = [];
    try {
      codes = Object.keys(localStorage).flatMap((key) => /^rumi\.table\.(.+)$/.exec(key)?.[1] ?? []);
    } catch { /* private mode */ }
    for (const code of codes) if (!memory.table(code)) memory.forgetTable(code);
  },

  rackOrder(code, round) {
    const saved = read('rack', null);
    return saved?.code === code && saved.round === round && Array.isArray(saved.order) ? saved.order : [];
  },
  saveRackOrder: (code, round, order) => write('rack', { code, round, order }),
};
