// What this browser remembers between visits. Storage can be missing or full; the game works without it.

const DAY = 24 * 60 * 60 * 1000;

// `where` it lies: 'localStorage', or 'sessionStorage' for what only this tab needs. Even to ask for them can fail.
function read(key, fallback, where = 'localStorage') {
  try {
    return JSON.parse(globalThis[where].getItem(`rumi.${key}`)) ?? fallback;
  } catch {
    return fallback;
  }
}

/** Returns whether it worked. */
function write(key, value, where = 'localStorage') {
  try {
    globalThis[where].setItem(`rumi.${key}`, JSON.stringify(value));
    return true;
  } catch { // private mode or full
    return false;
  }
}

function remove(key, where = 'localStorage') {
  try {
    globalThis[where].removeItem(`rumi.${key}`);
  } catch { /* private mode */ }
}

/** The codes behind this name: 'GTKM' for 'rumi.table.GTKM'. */
function codesOf(name) {
  try {
    return Object.keys(localStorage).filter((key) => key.startsWith(`rumi.${name}.`)).map((key) => key.split('.')[2]);
  } catch { // private mode
    return [];
  }
}

const isText = (value) => typeof value === 'string';
const VISITOR = /^[\w-]{20,64}$/;
const MOST_VISITS = 30;
let guideSeen = false; // since this page was loaded, for a browser that keeps nothing

export const memory = {
  name() {
    const name = read('name', '');
    return isText(name) ? name : '';
  },
  saveName: (name) => write('name', name),

  soundOn: () => read('sound', true),
  saveSound: (on) => write('sound', on),

  /** 'lv' for everybody who didn't choose English in the game. */
  language: () => (read('language', 'lv') === 'en' ? 'en' : 'lv'),
  saveLanguage: (language) => write('language', language),

  /** Whether the guide has been open on this device. Until then it opens by itself. */
  guideSeen: () => guideSeen || read('guide', false) === true,
  saveGuideSeen() {
    guideSeen = true;
    write('guide', true);
  },

  /**
   * Seats are kept per table, so a reload finds the right one even with two tables open: { token, hosting, hostName, at }.
   * With `hosting` the table itself is on this device, and without it there is no seat to go back to. A game against bots
   * has their `level` as well, and a seat at a friend's table `proves` as in online/socket.js. Damaged ones are left out.
   */
  seats() {
    const held = Object.entries(read('seats', {}))
      .filter(([code, seat]) => isText(seat?.token) && (seat.hosting ? memory.table(code) !== null : Date.now() - seat.at < DAY));
    return Object.fromEntries(held);
  },
  saveSeat(code, seat) {
    const seats = { ...memory.seats(), [code]: { ...seat, at: Date.now() } };
    write('seats', seats);
    for (const old of codesOf('rack')) if (!seats[old]) remove(`rack.${old}`);
  },
  /**
   * Someone in another tab can have taken a seat at the same table since. Theirs has another token, and stays.
   * A table on this device that is gone already took its seat out of seats(), but not yet out of the storage.
   */
  forgetSeat(code, token) {
    const { [code]: seat, ...rest } = memory.seats();
    if (token && seat && seat.token !== token) return;
    write('seats', rest);
    remove(`rack.${code}`);
  },

  /**
   * What this browser is called at a friend's table, where nobody else hears it: the host can send somebody away for good.
   * It has another name at every table, so two hosts can't find out that it is the same. `make()` makes one up.
   */
  visitorAt(code, make) {
    const visits = Object.entries(read('visits', {})).filter(([, visitor]) => isText(visitor) && VISITOR.test(visitor));
    const known = visits.find(([table]) => table === code)?.[1] ?? make();
    write('visits', Object.fromEntries([...visits.filter(([table]) => table !== code), [code, known]].slice(-MOST_VISITS)));
    return known;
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
    const saved = read(`table.${code}`, null) ?? read(`table.${code}`, null, 'sessionStorage');
    return saved?.until > Date.now() ? saved.table ?? null : null;
  },
  /**
   * When the storage is full, what lies there is from some turns ago, and to go on from that would take them back for
   * everyone. So it goes, and the table is kept for this tab alone: that is enough for a reload.
   */
  saveTable(code, table, until) {
    const kept = write(`table.${code}`, { until, table });
    if (kept) return remove(`table.${code}`, 'sessionStorage');
    remove(`table.${code}`);
    write(`table.${code}`, { until, table }, 'sessionStorage');
  },
  forgetTable(code) {
    remove(`table.${code}`);
    remove(`table.${code}`, 'sessionStorage');
  },
  /** Makes room: nobody came back to these in time. */
  sweepTables() {
    for (const code of codesOf('table')) if (!memory.table(code)) memory.forgetTable(code);
  },

  /**
   * What only this page knows of a game: the order I gave my tiles, and `seen`: { n, turns }, what turnsSince() gave in turn n,
   * or null. Goes with the seat.
   */
  game(code, round) {
    const saved = read(`rack.${code}`, null) ?? read('rack', null); // once there was one for all tables
    const { order, seen } = saved?.code === code && saved.round === round ? saved : {};
    const whole = Array.isArray(seen?.turns) && seen.turns.every((one) => Array.isArray(one?.laid) && Array.isArray(one.moved));
    return { order: Array.isArray(order) ? order : [], seen: whole ? seen : null };
  },
  saveGame: (code, round, { order, seen }) => write(`rack.${code}`, { code, round, order, seen }),
};
