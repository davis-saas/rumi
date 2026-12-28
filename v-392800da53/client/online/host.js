// A table that runs on this page, instead of on a server: the rooms, the desk and the clock from table/, for one table whose
// host is the player here. Friends come in through peers.js, and the player's own page through a HostSocket.
//
// A game against bots is such a table too, only that it stays closed to friends: bots.js fills the other seats.
//
// After every change the whole table is saved on this device. So it goes on where it was after a reload, a crash, or when
// a phone threw the page out of its memory. Only one tab may run a table, or there would be two versions of one game.

import { TableClock } from '../../table/clock.js';
import { Desk } from '../../table/desk.js';
import { Rooms, keptFor } from '../../table/rooms.js';
import { memory } from '../memory.js';
import { Bots } from './bots.js';
import { HostSocket, openTable } from './socket.js';

const BOTS = 2; // at a new table, until the player chooses
const RELOADING = 1500; // ms. A page that is loaded again can hold on to its table for a moment

/** Resolves to whether this tab has the table now, until `signal` ends that. `onLost`: another tab took it away. */
function claim(code, { takeOver, signal, onLost }) {
  if (!navigator.locks) { // a page without https: the latest tab gets it, and shows that by saving
    addEventListener('storage', ({ key }) => { if (key === `rumi.table.${code}`) onLost(); }, { signal });
    return true;
  }
  return new Promise((resolve) => {
    let mine = false;
    const hold = () => {
      mine = true;
      resolve(true);
      return signal.aborted ? null : new Promise((release) => { signal.addEventListener('abort', release); });
    };
    const waiting = new AbortController();
    setTimeout(() => waiting.abort(), RELOADING);
    navigator.locks.request(`rumi.table.${code}`, takeOver ? { steal: true } : { signal: waiting.signal }, hold)
      .catch(() => (mine ? onLost() : resolve(false)));
  });
}

/**
 * Runs table `code` as it was saved here, or without a code a new one. `takeOver`: also if another tab has it now.
 * `level` is for a game against bots: how well they play, 'easy' or 'hard'. Without it the table is for friends.
 *
 * Resolves to { code, openSocket(), changeBots(), close() }, or to { error }: 'REPLACED' if another tab runs it, 'NO_ROOM'
 * if what was saved is gone or damaged. The first message has to be the host's own create or resume: once they sit, the
 * others can come. changeBots({ count, level }) is for between games, and changes what it is given.
 * `onStatus` as in peers.js. `onLost()`: another tab took the table over, and this one has stopped.
 * close() stops the table, and what was saved stays. When it closes for good, that is deleted.
 */
export async function hostTable({ code = null, takeOver = false, level = null, onStatus, onLost }) {
  const stop = new AbortController();
  const { signal } = stop;
  const claimed = (table, how) => claim(table, { takeOver: how, signal, onLost: () => { close(); onLost(); } });
  if (code && !(await claimed(code, takeOver))) return { error: 'REPLACED' };

  let room = null;
  let opened = false; // the host sits, so the others can come
  let peers = null;

  const clock = new TableClock({ onGap: () => rooms.announce() });
  const rooms = new Rooms({
    clock,
    hosted: true,
    onChange(changed) {
      room = changed;
      save();
      desk.broadcast(room);
      if (!opened) open();
      bots?.follow(room);
    },
    onBroken: (broken, error) => desk.closeBroken(broken, error),
    onClosed(closed) {
      room = null;
      bots?.close();
      memory.forgetTable(closed.code);
    },
  });
  const desk = new Desk({ rooms, clock });
  const bots = level && new Bots({ desk, clock, level });

  function open() {
    opened = true;
    if (!code) claimed(room.code, false); // nobody else can know it yet
    if (!bots) {
      peers = openTable({ code: room.code, desk, onStatus });
    } else if (!code) {
      room.changeSettings(room.hostId, { turnSeconds: 0 }); // nobody has to wait
      bots.seat(room, BOTS);
    }
  }

  function save() {
    if (room) memory.saveTable(room.code, room.save(), Date.now() + keptFor(room));
  }

  function close() {
    if (signal.aborted) return;
    stop.abort();
    room = null; // from here on another tab may be the one who saves it
    bots?.close();
    desk.close();
    rooms.closeAll();
    clock.stop();
    peers?.close();
  }

  memory.sweepTables();
  if (code && !rooms.restore(memory.table(code))) {
    close();
    memory.forgetTable(code);
    return { error: 'NO_ROOM' };
  }

  // The time left in the turn is only right at the moment of saving, and a page that goes away may not come back.
  addEventListener('pagehide', save, { signal });
  document.addEventListener('visibilitychange', save, { signal });

  return {
    get code() { return room?.code ?? code; },
    openSocket: () => new HostSocket(desk, { address: 'host' }),
    changeBots({ count, level: chosen }) {
      if (chosen) bots.level = chosen;
      if (count) bots.seat(room, count);
    },
    close,
  };
}
