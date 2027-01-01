import { MessageBucket } from './limits.js';
import { readMessage } from './messages.js';

const MAX_UNSENT = 1024 * 1024; // a phone that takes no data for this long is gone

// What a seated member may ask of their room. Each returns null or an error.
const SEATED = {
  settings: (room, id, message) => room.changeSettings(id, message),
  start: (room, id) => room.start(id),
  ready: (room, id, message) => room.ready(id, message.ready),
  draft: (room, id, message) => room.draft(id, message),
  end: (room, id, message) => room.end(id, message),
  draw: (room, id, message) => room.draw(id, message),
  remove: (room, id, message) => room.remove(id, message.id),
};

/** One browser. `room` and `member` are set while it holds a seat. */
class Connection {
  constructor(line, { address, friendsAddress = () => null }, bucket) {
    Object.assign(this, { line, address, friendsAddress, bucket });
    this.unseat();
  }

  seat(room, member) {
    this.room = room;
    this.member = member;
  }

  unseat() {
    this.seat(null, null);
  }

  send(message) {
    if (!this.line.open) return;
    if (this.line.unsent > MAX_UNSENT) this.line.close('TOO_SLOW');
    else this.line.send(JSON.stringify(message));
  }

  sendError(error) {
    this.send({ t: 'error', ...error });
  }
}

/**
 * Where messages from browsers become seats and moves, and the answers go out. The rooms decide; this only carries
 * messages. It works the same over any kind of line:
 *
 *   line.send(text)    one message to the browser. Only called while the line is open.
 *   line.close(why)    hangs up: 'REPLACED', 'FLOODING' (don't read on), 'TOO_SLOW' (takes nothing, so no goodbye either)
 *                      or 'GOING_AWAY'. The line is not open any more after that.
 *   line.open          whether it still takes messages
 *   line.unsent        how much of what was sent is still waiting to go out, in bytes
 *
 * Whoever owns the lines calls opened(), received() for every message, and closed() once when a line is gone: also after
 * close(), but not from inside it. Whoever owns the rooms passes their changes on to broadcast(), and their mistakes to
 * closeBroken().
 */
export class Desk {
  /** `pace` can loosen the speed limit per connection: { size, perSecond }. */
  constructor({ rooms, clock, pace }) {
    Object.assign(this, { rooms, clock, pace });
    this.connections = new Set();
    this.byMember = new Map(); // member -> the connection in their seat
  }

  /**
   * A browser is here. Returns its connection, for the calls that follow. `address` is who calls, for the limits per
   * address; `friendsAddress()` where friends find this table if the browser's own address is of no use to them.
   */
  opened(line, caller) {
    const connection = new Connection(line, caller, new MessageBucket({ now: this.clock.now, ...this.pace }));
    this.connections.add(connection);
    return connection;
  }

  /** One message. `text` is null for something that isn't text. */
  received(connection, text) {
    if (!connection.line.open) return; // already hung up on
    this.#guard(connection, () => this.#receive(connection, text));
  }

  closed(connection) {
    this.connections.delete(connection);
    const { room, member } = connection;
    if (!member) return;
    this.byMember.delete(member);
    this.#guard(connection, () => room.disconnect(member.id));
  }

  /** Takes one message off what this connection may send. Whoever goes on after being told is hung up on. */
  paceOf({ line, bucket }) {
    const pace = bucket.take();
    if (pace === 'flood' && line.open) line.close('FLOODING');
    return pace;
  }

  /** Sends everyone at this table their own view of it. */
  broadcast(room) {
    for (const member of room.members.values()) this.byMember.get(member)?.send(room.viewFor(member.id));
  }

  /** A mistake inside one table closes that table and tells everyone at it. All others go on. */
  closeBroken(room, error) {
    console.error(`Table ${room.code} failed and was closed:`, error);
    this.#closeTable(room, 'NO_ROOM');
  }

  /** Hangs up on everyone, without a word to their tables. */
  close() {
    for (const connection of this.connections) {
      connection.unseat();
      connection.line.close('GOING_AWAY');
    }
  }

  #guard(connection, act) {
    const { room } = connection; // `act` may take a seat or give it up
    try {
      act();
    } catch (error) {
      if (connection.room ?? room) {
        this.closeBroken(connection.room ?? room, error);
      } else {
        console.error('A message could not be handled:', error);
        connection.sendError({ code: 'BAD_MESSAGE' });
      }
    }
  }

  /** Puts everyone out, tells them why, and forgets the table. */
  #closeTable(room, code) {
    for (const connection of this.connections) if (connection.room === room) this.#putOut(connection, code);
    this.rooms.close(room);
  }

  /** Takes someone's seat away and tells them why. */
  #putOut(connection, code) {
    this.byMember.delete(connection.member);
    connection.unseat();
    connection.sendError({ code });
  }

  #receive(connection, text) {
    const pace = this.paceOf(connection);
    if (pace === 'flood') return;
    if (pace === 'tooFast') return connection.sendError({ code: 'TOO_FAST' });

    const message = text === null ? null : readMessage(text);
    if (!message) return connection.sendError({ code: 'BAD_MESSAGE' });

    const { room, member, address } = connection;
    switch (message.t) {
      case 'ping':
        return connection.send({ t: 'pong', now: this.clock.now() });
      case 'create':
        return this.#takeSeat(connection, () => this.rooms.create(message.name, address));
      case 'join':
        return this.#takeSeat(connection, () => this.rooms.join(message.code, message.name, address, message));
      case 'resume':
        return this.#takeSeat(connection, () => this.rooms.resume(message.code, message.token, address));
    }

    if (!member) return connection.sendError({ code: 'NOT_IN_ROOM' });
    if (message.t === 'leave') {
      connection.unseat();
      this.byMember.delete(member);
      if (member.id === room.hostId) this.#closeTable(room, 'HOST_LEFT'); // the table runs on their device
      else room.leave(member.id);
      return;
    }
    const friend = message.t === 'remove' ? room.members.get(message.id) : null;
    const theirs = this.byMember.get(friend);
    const error = SEATED[message.t](room, member.id, message);
    if (error) connection.sendError(error);
    else if (theirs) this.#putOut(theirs, room.isBarred(friend) ? 'REMOVED' : 'SEAT_GONE'); // freed while they were still connected
  }

  /** `enter` finds the seat and returns { room, member } or { error }. */
  #takeSeat(connection, enter) {
    if (connection.member) return connection.sendError({ code: 'NOT_NOW' }); // one seat per connection: leave first
    const { error, room, member } = enter();
    if (error) return connection.sendError(error);

    const older = this.byMember.get(member);
    if (older) {
      this.#putOut(older, 'REPLACED');
      older.line.close('REPLACED');
    }
    connection.seat(room, member);
    this.byMember.set(member, connection);
    connection.send({ t: 'joined', code: room.code, token: member.token, you: member.id, address: connection.friendsAddress() });
    connection.send(room.viewFor(member.id));
  }
}
