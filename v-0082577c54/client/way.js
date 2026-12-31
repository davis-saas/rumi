// The way from this page to a table, for the line in net.js. At home there is one for all of them: the server. Online this
// page runs the table itself if it was started here, and otherwise it looks for the friend's page that does. A game against
// bots runs on this page in both cases.
//
//   to(code, { hosting, takeOver, level }, ready)
//                  gets ready for a table, or for a new one if `code` is null. ready(null) says that sockets can be opened now,
//                  ready(error) that they can't: an error code as from the table. It isn't called if something else was
//                  asked for since. For the table it already leads to nothing changes. `level` as in online/host.js.
//   openSocket()   for createLine(). Gets the seat to go back to, as in online/socket.js
//   proves         whether the host has shown that he is the one, as in online/socket.js
//   changeBots()   as in online/host.js
//   retry()        for someone who can't wait
//   close()        ends it. What was sent before still goes out.

import { online, serverAddress } from './place.js';

const server = { openSocket: () => new WebSocket(serverAddress()) };

/** The program for tables on a page. */
async function load() {
  for (;;) {
    try {
      const [{ hostTable }, { findTable }] = await Promise.all([import('./online/host.js'), import('./online/socket.js')]);
      return { hostTable, findTable };
    } catch {
      await new Promise((again) => { setTimeout(again, 3000); });
    }
  }
}

/** `onStatus(status)` as in online/peers.js. `onLost()`: this page ran the table, and another tab took it over. */
export function createWay({ onStatus, onLost }) {
  let loaded = online ? load() : null; // before the first table: by then the network can be gone. At home few ever need it.
  let table = null; // where it leads
  let asked = 0; // counts what was asked for, so that a late answer can be told from the latest

  const way = {
    async to(code, { hosting, takeOver, level }, ready) {
      if (table && table.code === code) return ready(null);
      way.close();
      if (!online && !hosting) {
        table = server;
        return ready(null);
      }
      const mine = asked;
      loaded ??= load();
      const { hostTable, findTable } = await loaded;
      if (mine !== asked) return undefined;
      const found = hosting ? await hostTable({ code, takeOver, level, onStatus, onLost }) : findTable({ code, onStatus });
      if (mine !== asked) return found.close?.();
      if (found.error) return ready(found.error);
      table = found;
      return ready(null);
    },
    openSocket: (seat) => table.openSocket(seat),
    get proves() { return table?.proves ?? false; },
    changeBots: (change) => table.changeBots(change),
    retry: () => table?.retry?.(),
    close() {
      asked++;
      table?.close?.();
      table = null;
    },
  };
  return way;
}
