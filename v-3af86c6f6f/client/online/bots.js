// The bots at the table of somebody who plays alone. What they play comes from table/bot.js. Here they sit down, think for
// a while, and show their move one set after the other, slowly enough to follow it.
//
// A bot is a player like any other: it has a line to the Desk, knows only what the state message for its own seat says,
// and sends only what a friend's page could send. So it can't see other racks, and the rules hold for it too.

import { analyzeSet } from '../../shared/rules.js';
import { choosePlay } from '../../table/bot.js';
import { changes } from '../changes.js';
import { t } from '../language.js';
import { HostSocket } from './socket.js';

// In ms of table time
const THINKS = [2500, 4500];
const LOOK = 1500; // what one changed set stays on the table before the next, or before the turn ends
const LOOK_TILE = 300; // and this much more for every tile that came to it
const LOOK_LAST = 2500; // and what ends the game, as the scores take the place of the table then
const MOVE = 16_000; // for all of them together, well within the shortest time limit: a big move goes faster
const GIVES_UP = 600; // after a move that was no good

/**
 * How the table gets from `board` to the sets in `wanted`, one changed set at a time: a list of boards, the last one is
 * finished. No tile may leave the table in between, so a set that is taken apart lies there in pieces for a moment.
 * `turn` is the number of the turn, for the ids of new sets.
 */
export function stepsTo(board, wanted, turn) {
  const before = new Set(board.map((set) => set.tiles.join()));
  const targets = wanted.filter((tiles) => !before.has(tiles.join())).map((tiles) => ({ id: null, tiles }));

  // A changed set takes the place of the old one that it shares most tiles with.
  const inPlace = new Map(); // id of an old set -> its target
  const pairs = targets.flatMap((target) => board.map(({ id, tiles }) => (
    { target, id, shared: tiles.filter((tile) => target.tiles.includes(tile)).length })));
  for (const { target, id, shared } of pairs.sort((a, b) => b.shared - a.shared)) {
    if (shared === 0 || target.id !== null || inPlace.has(id)) continue;
    target.id = id;
    inPlace.set(id, target);
  }
  targets.forEach((target, i) => { target.id ??= `t${turn}-${i + 1}`; });

  const goal = new Map(targets.flatMap((target) => target.tiles.map((tile) => [tile, target])));
  const ids = [...new Set([...board, ...targets].map((set) => set.id))];

  /** The table once the sets in `done` lie there. Other tiles stay where they are, or wait where they will go if that place is taken. */
  function tableWith(done) {
    const table = new Map(ids.map((id) => [id, []]));
    for (const { id, tiles } of board) {
      for (const tile of tiles.filter((one) => !done.has(goal.get(one)))) {
        table.get(done.has(inPlace.get(id)) ? goal.get(tile).id : id).push(tile);
      }
    }
    for (const { id, tiles } of done) table.set(id, tiles);
    // A set that has come together while its tiles waited lies there in its right order. That needs no step of its own.
    for (const [id, tiles] of table) {
      const target = goal.get(tiles[0]);
      if (target?.id === id && tiles.length === target.tiles.length && tiles.every((tile) => goal.get(tile) === target)) table.set(id, target.tiles);
    }
    return [...table].map(([id, tiles]) => ({ id, tiles })).filter((set) => set.tiles.length > 0);
  }

  const steps = [];
  const done = new Set();
  while (done.size < targets.length) {
    // Next is the set that leaves the fewest in pieces.
    const [next] = targets.filter((target) => !done.has(target)).map((target) => {
      const table = tableWith(new Set([...done, target]));
      return { table, broken: table.filter((set) => !analyzeSet(set.tiles)).length };
    }).sort((a, b) => a.broken - b.broken);
    const laid = new Set(next.table.map((set) => set.tiles.join()));
    for (const target of targets) if (laid.has(target.tiles.join())) done.add(target); // what is left of a set can be one too
    steps.push(next.table);
  }
  return steps;
}

/** How long each step of a move stays: the times for `steps`, which begin at `board`. */
export function pauses(board, steps) {
  const times = steps.map((step, i) => {
    const { laid, moved } = changes(i === 0 ? board : steps[i - 1], step);
    return LOOK + LOOK_TILE * (laid.length + moved.length);
  });
  const all = times.reduce((sum, time) => sum + time, 0);
  return times.map((time) => time * Math.min(1, MOVE / all));
}

/** One bot in its seat, until close(). `bots.level` is how well they play now. */
class Bot {
  #turn = null; // the number of its turn, while that lasts
  #state = null;
  #readyFor = null; // the round after which it said so
  #timer = null;

  constructor(bots, { code, token }) {
    this.bots = bots;
    this.clock = bots.clock;
    this.socket = new HostSocket(bots.desk, { address: 'bot' });
    this.socket.onopen = () => this.#send({ t: 'resume', code, token });
    this.socket.onmessage = ({ data }) => this.#hear(JSON.parse(data));
  }

  close() {
    this.clock.clearTimeout(this.#timer);
    this.socket.onmessage = null;
    this.socket.close();
  }

  #send(message) {
    this.socket.send(JSON.stringify(message));
  }

  #soon(ms, act) {
    this.clock.clearTimeout(this.#timer);
    this.#timer = this.clock.setTimeout(act, ms);
  }

  #hear(message) {
    if (message.t === 'error' && this.#turn !== null) this.#soon(GIVES_UP, () => this.#draw());
    if (message.t !== 'state') return;
    this.#state = message;
    const { phase, round, turn, you } = message;
    if (phase === 'roundOver' && this.#readyFor !== round) {
      this.#readyFor = round;
      this.#send({ t: 'ready', ready: true });
    }
    const mine = turn?.playerId === you ? turn.n : null;
    if (mine === this.#turn) return;
    this.#turn = mine;
    this.clock.clearTimeout(this.#timer);
    if (mine !== null) this.#soon(THINKS[0] + Math.random() * (THINKS[1] - THINKS[0]), () => this.#play());
  }

  #draw() {
    this.#send({ t: 'draw', turn: this.#turn });
  }

  #play() {
    const steps = this.#decide();
    if (!steps) return this.#draw();
    const times = pauses(this.#state.board, steps);
    const onTable = new Set(steps.at(-1).flatMap((set) => set.tiles));
    if (this.#state.rack.every((id) => onTable.has(id))) times[times.length - 1] += LOOK_LAST;
    const show = (i) => {
      const [t, board] = i < steps.length ? ['draft', steps[i]] : ['end', steps.at(-1)];
      this.#send({ t, turn: this.#turn, board });
      if (t === 'draft') this.#soon(times[i], () => show(i + 1));
    };
    return show(0);
  }

  /** The move as stepsTo() gives it, or null to draw. A mistake in here must never hold up the game. */
  #decide() {
    const { rack, board, players, you } = this.#state;
    const { opened } = players.find((player) => player.id === you);
    try {
      const sets = choosePlay({ rack, board: board.map((set) => set.tiles), opened, level: this.bots.level });
      return sets && stepsTo(board, sets, this.#turn);
    } catch (error) {
      console.error('A bot could not decide, and draws:', error);
      return null;
    }
  }
}

/** All bots of one table. `level` is 'easy', 'medium' or 'hard', and can be changed at any time. */
export class Bots {
  #seated = new Map(); // member id -> Bot
  #sentAway = { since: 0, bots: [] }; // the members that had to go since this game, in the order they sat

  constructor({ desk, clock, level }) {
    Object.assign(this, { desk, clock, level });
  }

  /**
   * Makes them `count`. Whoever came last goes first, and comes back first: until the next deal a tap on the wrong number
   * costs nobody what they have won.
   */
  seat(room, count) {
    if (this.#sentAway.since !== room.roundNumber) this.#sentAway = { since: room.roundNumber, bots: [] };
    const away = this.#sentAway.bots;
    const bots = [...room.members.values()].filter((member) => member.bot);
    const tooMany = bots.slice(count);
    for (const { id } of tooMany) room.leave(id);
    away.unshift(...tooMany);
    for (const bot of away.splice(0, count - bots.length)) room.takeBack(bot);

    const names = new Set([...room.members.values()].map((member) => member.name.toLowerCase()));
    const free = t.botNames.filter((name) => !names.has(name.toLowerCase()));
    while (room.members.size <= count) room.join(free.shift(), { bot: true }); // and the player
  }

  /** After every change at the table: a bot that has just sat down gets its line, also after a reload, and one that left hangs up. */
  follow(room) {
    for (const [id, bot] of this.#seated) {
      if (room.members.has(id)) continue;
      bot.close();
      this.#seated.delete(id);
    }
    for (const { id, token, bot } of room.members.values()) {
      if (bot && !this.#seated.has(id)) this.#seated.set(id, new Bot(this, { code: room.code, token }));
    }
  }

  close() {
    for (const bot of this.#seated.values()) bot.close();
    this.#seated.clear();
  }
}
