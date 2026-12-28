// A table that runs on this page, instead of on a server: the rooms, the desk and the clock from table/, for one table whose
// host is the player here. Friends come in through peers.js, and the player's own page through a HostSocket.
//
// After every change the whole table is saved on this device. So it goes on where it was after a reload, a crash, or when
// a phone threw the page out of its memory. Only one tab may run a table, or there would be two versions of one game.

import { TableClock } from '../../table/clock.js';
import { Desk } from '../../table/desk.js';
import { Rooms, keptFor } from '../../table/rooms.js';
import { memory } from '../memory.js';
import { HostSocket, openTable } from './socket.js';

const RELOADING = 1500; // ms. A page that is loaded again can hold on to its table for a moment

/** Resolves to whether this tab has the table now, until `signal` ends that. `onLost`: another tab took it away. */
function claim(code, { takeOver, signal, onLost }) {
  if (!navigator.locks) return true;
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
 *
 * Resolves to { code, openSocket(), close() }, or to { error }: 'REPLACED' if another tab runs it, 'NO_ROOM' if what was
 * saved is gone or damaged. The first message has to be the host's own create or resume: once they sit, friends can come.
 * `onStatus` as in peers.js. `onLost()`: another tab took the table over, and this one has stopped.
 * close() stops the table, and what was saved stays. When it closes for good, that is deleted.
 */
export async function hostTable({ code = null, takeOver = false, onStatus, onLost }) {
  const stop = new AbortController();
  const { signal } = stop;
  const claimed = (table, how) => claim(table, { takeOver: how, signal, onLost: () => { close(); onLost(); } });
  if (code && !(await claimed(code, takeOver))) return { error: 'REPLACED' };

  let room = null;
  let peers = null;

  const clock = new TableClock({ onGap: () => rooms.announce() });
  const rooms = new Rooms({
    clock,
    hosted: true,
    onChange(changed) {
      room = changed;
      save();
      desk.broadcast(room);
      if (peers) return;
      peers = openTable({ code: room.code, desk, onStatus });
      if (!code) claimed(room.code, false); // nobody else can know it yet
    },
    onBroken: (broken, error) => desk.closeBroken(broken, error),
    onClosed(closed) {
      room = null;
      memory.forgetTable(closed.code);
    },
  });
  const desk = new Desk({ rooms, clock });

  function save() {
    if (room) memory.saveTable(room.code, room.save(), Date.now() + keptFor(room));
  }

  function close() {
    if (signal.aborted) return;
    stop.abort();
    room = null; // from here on another tab may be the one who saves it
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
    close,
  };
}
