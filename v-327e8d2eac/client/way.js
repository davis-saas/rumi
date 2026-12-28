// The way from this page to a table, for the line in net.js. At home there is one for all of them: the server. Online this
// page runs the table itself if it was started here, and otherwise it looks for the friend's page that does.
//
//   to(code, { hosting, takeOver }, ready)
//                  gets ready for a table, or for a new one if `code` is null. ready(null) says that sockets can be opened now,
//                  ready(error) that they can't: an error code as from the table. It isn't called if something else was
//                  asked for since. For the table it already leads to nothing changes.
//   openSocket()   for createLine()
//   retry()        for someone who can't wait
//   close()        ends it. What was sent before still goes out.

import { online, serverAddress } from './place.js';

function toServer() {
  return {
    to: (code, how, ready) => ready(null),
    openSocket: () => new WebSocket(serverAddress()),
    retry() {},
    close() {},
  };
}

/** The program for playing online. It isn't needed before the first table, but by then the network can be gone. */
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

function toFriends({ onStatus, onLost }) {
  const loaded = load();
  let table = null; // where it leads
  let asked = 0; // counts what was asked for, so that a late answer can be told from the latest

  const way = {
    async to(code, { hosting, takeOver }, ready) {
      if (table && table.code === code) return ready(null);
      way.close();
      const mine = asked;
      const { hostTable, findTable } = await loaded;
      if (mine !== asked) return undefined;
      const found = hosting ? await hostTable({ code, takeOver, onStatus, onLost }) : findTable({ code, onStatus });
      if (mine !== asked) return found.close?.();
      if (found.error) return ready(found.error);
      table = found;
      return ready(null);
    },
    openSocket: () => table.openSocket(),
    retry: () => table?.retry?.(),
    close() {
      asked++;
      table?.close();
      table = null;
    },
  };
  return way;
}

/** `onStatus({ offline, outdated })` as in online/peers.js. `onLost()`: this page ran the table, and another tab took it over. */
export const createWay = online ? toFriends : toServer;
