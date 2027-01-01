import { MAX_PLAYERS, MIN_PLAYERS } from '../shared/rules.js';
import { AWAY_TURN, CUPS } from '../shared/table.js';
import { cleanName, uniqueName } from './names.js';
import { sameToken, shuffled } from './random.js';
import { Round } from './round.js';
import { FORMAT, isSavedTable } from './saved.js';
import { TurnClock } from './turn-clock.js';

export const SEAT_HELD = 10 * 60_000; // in the lobby, for someone away while others are there
export const SEAT_SPARED = 2 * 60_000; // during a match, before a latecomer's seat can go to somebody else at a full table
export const FREE_AFTER = 30_000; // how long someone has to be away before friends can free their seat
export const IDLE_TURN = 3 * 60_000; // the same for someone here whose turn stands still
export const AWAY_TURN_AGAIN = 5_000; // instead of AWAY_TURN, once they have missed a turn
export const BLINK = 10_000; // away for less than this, somebody is dealt in all the same
export const DEAL_WAIT = 60_000; // how long the automatic deal waits for a player who is away
const EVENTS_KEPT = 8;
const FREED_KEPT = 30; // tokens of seats that are gone. Who comes back to one is told so
const BARRED_KEPT = 100;
const UNSAVED = 1_000_000; // more states than can have been sent after the last one that was saved
const SAVED_AS_IS = [
  'code', 'hostId', 'lastMember', 'phase', 'settings', 'match', 'roundNumber', 'turnNumber', 'result', 'events', 'lastEvent',
];

const refuse = (code, details) => ({ code, ...details });
const pick = (from, names) => Object.fromEntries(names.map((name) => [name, from[name]]));

/**
 * One table: who sits there, their scores, and the round being played.
 *
 * The outside world is injected: `clock` ({ now, setTimeout, clearTimeout, epoch? }), `randomInt(max)`, `makeToken()`
 * and `onChange(room)`, called once after every change so that everybody can be sent viewFor(their id).
 * `shuffle` can be replaced to fix the deck. `hosted`: the table runs on a player's device, and whoever sits down first
 * is that player, the host.
 *
 * Methods named after a message return null, or an error { code, points? } for the member who sent it.
 */
export class Room {
  constructor({ code, clock, randomInt, makeToken, hosted = false, onChange = () => {}, shuffle = (tiles) => shuffled(tiles, randomInt) }) {
    Object.assign(this, { code, clock, makeToken, hosted, onChange, shuffle });
    this.members = new Map(); // id -> member, in join order
    this.lastMember = 0;
    this.freed = []; // tokens of people who lost their seat or gave it up, the latest last
    this.barred = []; // the `visitor` of those whom the host sent away, the latest last
    this.hostId = null; // stays null on a server
    this.phase = 'lobby';
    this.settings = { turnSeconds: 60, rounds: 1, cloth: 'green', open: false }; // open: on the list of every start page, online
    this.match = { game: 0, games: 0, over: false, winnerIds: [] };
    this.round = null; // kept during roundOver, null in the lobby
    this.roundNumber = 0;
    this.turnNumber = 0; // never starts again, so a late message can't match a turn of another round
    this.result = null;
    this.events = [];
    this.lastEvent = 0;
    this.version = 0;
    this.turnClock = new TurnClock({ clock, onExpire: () => this.#turnTimedOut() });
    this.heardAt = 0; // when the current player last did something, or their turn began
    this.occupiedAt = 0; // when the table stopped being empty
    this.autoDealAt = null; // set while everyone here is ready and a player who is away is waited for
    this.timer = null; // see #schedule()
  }

  // ---- Kept and brought back

  /** The whole table as plain JSON, to be written down at once: it still shares its lists with the table. Holds all secrets. */
  save() {
    return {
      format: FORMAT,
      now: this.clock.now(),
      ...pick(this, SAVED_AS_IS),
      version: this.version,
      heardAt: this.heardAt,
      occupiedAt: this.occupiedAt,
      members: [...this.members.values()],
      freed: this.freed,
      barred: this.barred,
      round: this.round?.save() ?? null,
      turnClock: this.turnClock.save(),
      // Not autoDealAt: restored, nobody is here, and then there is none.
    };
  }

  /**
   * The table that `saved` was made from, or null if it is damaged. `outside` is what the constructor takes, without the code.
   * The time in between doesn't count: every moment is moved to the clock of now. Everyone who was here is away from now
   * on, so the turn waits with the time it had left until a player is back.
   */
  static restore(saved, outside) {
    if (!isSavedTable(saved)) return null;
    const room = new Room({ ...outside, code: saved.code });
    const later = room.clock.now() - saved.now;
    Object.assign(room, pick(saved, SAVED_AS_IS), {
      version: saved.version + UNSAVED,
      heardAt: saved.heardAt + later,
      occupiedAt: saved.occupiedAt + later,
      freed: saved.freed ?? [],
      barred: saved.barred ?? [],
      settings: { ...saved.settings, open: saved.settings.open ?? false },
      round: saved.round && new Round(room.shuffle, saved.round),
    });
    for (const member of saved.members) {
      room.members.set(member.id, { ...member, awaySince: member.connected ? null : member.awaySince + later });
    }
    room.turnClock.restore(saved.turnClock, later);
    for (const member of room.#connected()) room.#goesAway(member);
    return room;
  }

  // ---- Seats

  /**
   * Returns { member } or { error }. `bot`: the page plays this one itself. Only a table for one player has bots.
   * `id` is a secret that the page made up for this one time. If nobody tells it that it sits, it asks again with the same
   * one, and that is no second friend. `visitor` is another one, always the same for one browser at this table: whoever the
   * host sent away doesn't get in again with it. `listed`: they picked the table from the list of open ones, and have no code.
   */
  join(rawName, { bot = false, id, visitor, listed = false } = {}) {
    const seated = id && [...this.members.values()].find((one) => one.joinId === id);
    if (seated) return this.resume(seated.token);
    if (this.isBarred({ visitor })) return { error: refuse('REMOVED') };
    if (listed && !this.settings.open) return { error: refuse('NOT_OPEN') }; // closed a moment ago, or somebody else put it there
    const name = cleanName(rawName);
    if (!name) return { error: refuse('BAD_NAME') };
    if (this.members.size >= MAX_PLAYERS && !this.#spareSeat()) return { error: refuse('ROOM_FULL') };
    const others = [...this.members.values()];
    const member = {
      id: `p${++this.lastMember}`,
      token: this.makeToken(),
      name: uniqueName(name, new Set(others.map((other) => other.name))),
      cup: CUPS.find((cup) => !others.some((other) => other.cup === cup)),
      connected: true,
      awaySince: null,
      missedTurn: false, // a turn ran out while they were away this time
      everDealt: false,
      wins: 0,
      score: 0,
      ready: false,
      ...(bot && { bot }),
      ...(id && { joinId: id }),
      ...(visitor && { visitor }),
    };
    if (!this.anyoneConnected) this.occupiedAt = this.clock.now();
    this.members.set(member.id, member);
    if (this.hosted) this.hostId ??= member.id;
    this.#log('joined', { playerId: member.id, name: member.name });
    this.#changed();
    return { member };
  }

  /** Seats a bot that left since the last game again, with all it had won. Between games. */
  takeBack(bot) {
    this.members.set(bot.id, bot);
    if (this.result) this.round.order = this.result.order.filter((id) => this.members.has(id));
    this.#changed();
  }

  /** Returns { member } or { error }. Resuming a seat that is still connected is fine: the caller drops the old socket. */
  resume(token) {
    const member = [...this.members.values()].find((one) => sameToken(one.token, token));
    if (!member) return { error: refuse('SEAT_GONE') };
    if (!member.connected) {
      const now = this.clock.now();
      const wasGone = now >= member.awaySince + AWAY_TURN; // for less, only the line dropped: the page comes back by itself
      if (!this.anyoneConnected) this.occupiedAt = now;
      member.connected = true;
      member.awaySince = null;
      member.missedTurn = false;
      if (this.phase === 'playing') {
        this.#pauseIfNobodyIsHere();
        if (this.round.currentId === member.id) {
          if (wasGone) this.heardAt = now;
          this.turnClock.playerBack();
        }
      }
    }
    this.#changed();
    return { member };
  }

  disconnect(memberId) {
    const member = this.members.get(memberId);
    if (!member?.connected) return;
    this.#goesAway(member);
    this.#changed();
  }

  leave(memberId) {
    this.#dropMember(this.members.get(memberId));
    this.#changed();
    return null;
  }

  /**
   * Someone frees a friend's seat. The friend can still be connected: see #canFree(). Whoever is, and gives the host no
   * other reason, was sent away, and can't come back. A phone that lost its line can.
   */
  remove(memberId, id) {
    const member = this.members.get(id);
    if (!member) return null; // already gone, which is what was asked for
    if (!this.#canFree(memberId, member)) return refuse('NOT_NOW');
    if (member.visitor && member.connected && this.phase !== 'playing') this.barred = [...this.barred, member.visitor].slice(-BARRED_KEPT);
    this.#dropMember(member, memberId);
    this.#changed();
    return null;
  }

  /** Whether the host sent this one away. */
  isBarred({ visitor }) {
    return visitor !== undefined && this.barred.includes(visitor);
  }

  get anyoneConnected() {
    return [...this.members.values()].some((member) => member.connected);
  }

  /** The secrets of all seats, also of those that are gone. Only the host and whoever sits or sat there know one. */
  get tokens() {
    return [...[...this.members.values()].map((member) => member.token), ...this.freed];
  }

  // ---- Between rounds

  changeSettings(memberId, { turnSeconds = this.settings.turnSeconds, rounds = this.settings.rounds, cloth = this.settings.cloth, open = this.settings.open }) {
    if (!this.#leads(memberId)) return refuse('HOST_ONLY');
    if (open && !this.hosted) return refuse('NOT_NOW'); // a server has no list
    const changed = {
      ...(turnSeconds !== this.settings.turnSeconds && { turnSeconds }),
      ...(rounds !== this.settings.rounds && { rounds }),
    };
    const sameGame = Object.keys(changed).length === 0;
    if (this.phase === 'playing' && !sameGame) return refuse('NOT_NOW');
    this.settings = { turnSeconds, rounds, cloth, open };
    if (this.phase === 'roundOver' && !sameGame) this.#log('settings', { playerId: memberId, ...changed }); // the lobby shows them
    this.#changed();
    return null;
  }

  start(memberId = this.hostId) {
    if (!this.#leads(memberId)) return refuse('HOST_ONLY');
    if (this.phase === 'playing') return refuse('NOT_NOW');
    if (this.#connected().length < MIN_PLAYERS) return refuse('NEED_PLAYERS');
    this.#deal();
    this.#changed();
    return null;
  }

  ready(memberId, ready) {
    if (this.phase !== 'roundOver') return refuse('NOT_NOW');
    this.members.get(memberId).ready = ready;
    this.#changed();
    return null;
  }

  // ---- Playing

  draft(memberId, { turn, board }) {
    return this.#duringTurn(memberId, turn, () => {
      if (this.#comesTooLate(board)) return null;
      const reason = this.round.setDraft(board);
      if (reason) return refuse(reason);
      this.#changed();
      return null;
    });
  }

  end(memberId, { turn, board }) {
    return this.#duringTurn(memberId, turn, () => {
      const { ok, reason, played, points, first } = this.round.play(board);
      if (!ok) {
        if (!this.#comesTooLate(board)) this.round.setDraft(board);
        this.#changed();
        return refuse(reason, reason === 'FIRST_MOVE_TOO_LOW' ? { points } : {});
      }
      this.#log('played', { playerId: memberId, count: played.length, first });
      this.#finishTurn();
      return null;
    });
  }

  draw(memberId, { turn }) {
    return this.#duringTurn(memberId, turn, () => {
      const count = this.round.draw();
      if (count > 0) this.#log('drew', { playerId: memberId, count });
      else this.#log('passed', { playerId: memberId });
      this.#finishTurn();
      return null;
    });
  }

  // ---- What a member may see

  /** The whole state message for one member. This is the only place where game state leaves the table. */
  viewFor(memberId) {
    const { round } = this;
    return {
      t: 'state',
      v: this.version,
      now: this.clock.now(),
      epoch: this.clock.epoch ?? 0,
      code: this.code,
      host: this.hostId,
      phase: this.phase,
      round: this.roundNumber,
      match: this.match,
      settings: this.settings,
      you: memberId,
      players: [...this.members.values()].map((member) => this.#publicMember(member, memberId)),
      order: round?.order ?? [],
      board: round?.board ?? [],
      draft: round?.draft ?? null,
      poolCount: round?.pool.length ?? 0,
      rack: round?.racks.get(memberId) ?? [],
      drew: round?.drew.get(memberId) ?? [],
      laid: round?.laid ?? [],
      laidBy: round?.laidBy ?? null,
      turn: this.phase === 'playing' ? {
        n: this.turnNumber,
        playerId: round.currentId,
        endsAt: this.turnClock.endsAt,
        seconds: this.settings.turnSeconds,
        lastPass: round.lastPass,
      } : null,
      autoDealAt: this.autoDealAt,
      events: this.events,
      result: this.result,
    };
  }

  #publicMember(member, viewerId) {
    const { id, name, cup, connected, wins, score, ready, bot } = member;
    return {
      id, name, cup, connected,
      ...(bot && { bot }),
      inRound: this.round?.racks.has(id) ?? false,
      tileCount: this.round?.tileCount(id) ?? 0,
      opened: this.round?.opened.has(id) ?? false,
      wins, score, ready,
      getsTiles: this.phase !== 'playing' && this.#getsTiles(member),
      canFree: this.#canFree(viewerId, member),
    };
  }

  /** Tells everyone again how things stand, because the clock made a jump. */
  announce() {
    this.#changed();
  }

  /** Stops every timer. The room must not be used afterwards. */
  close() {
    this.turnClock.stop();
    this.clock.clearTimeout(this.timer);
  }

  // ---- Inside

  /** After every change, and whenever the clock brings one: does what is due and sends everyone the new state. */
  #changed() {
    this.#freeStaleSeats();
    this.#dealIfEveryoneIsReady();
    this.version++;
    this.#schedule();
    this.onChange(this);
  }

  /** One timer for all that happens here by the clock alone, apart from the turn itself. */
  #schedule() {
    const now = this.clock.now();
    const moments = [...this.members.values()].flatMap((member) => [this.#freeAt(member), this.#seatEndsAt(member), this.#missesDealAt(member)]);
    const next = Math.min(...[this.autoDealAt ?? Infinity, ...moments].filter((at) => at > now));
    this.clock.clearTimeout(this.timer);
    this.timer = next < Infinity && this.anyoneConnected ? this.clock.setTimeout(() => this.#changed(), next - now) : null;
  }

  /** When friends may free this seat: its owner is away for a while, or it is their turn and nothing comes from them. */
  #freeAt({ id, connected, awaySince }) {
    if (id === this.hostId) return Infinity;
    if (!connected) return awaySince + FREE_AFTER;
    return this.phase === 'playing' && this.round.currentId === id ? this.heardAt + IDLE_TURN : Infinity;
  }

  /** When this seat is freed by itself. */
  #seatEndsAt({ id, connected, awaySince }) {
    return this.phase === 'lobby' && !connected && id !== this.hostId ? Math.max(awaySince, this.occupiedAt) + SEAT_HELD : Infinity;
  }

  /** From when on a deal would leave out this member, who is away. */
  #missesDealAt({ connected, ready, awaySince }) {
    return this.phase === 'playing' || connected || ready ? Infinity : awaySince + BLINK;
  }

  /** Who is dealt in. Short turns look after whoever isn't back when their turn comes. */
  #getsTiles(member) {
    return this.clock.now() < this.#missesDealAt(member);
  }

  /**
   * Whether this member may free that one's seat now. Someone who only watches can't, as long as a player is here. The
   * host can free any seat between games: whoever has the code can sit down, strangers too. Bots go another way.
   */
  #canFree(memberId, member) {
    if (member.id === memberId || member.bot) return false;
    if (memberId === this.hostId && this.phase !== 'playing') return true;
    if (this.clock.now() < this.#freeAt(member)) return false;
    const plays = (id) => this.phase === 'playing' && this.round.racks.has(id);
    return !plays(member.id) || plays(memberId) || !this.#anyPlayerHere;
  }

  /** Whether this member decides when a game begins and how it is played: the host, and on a server, which has none, everyone. */
  #leads(memberId) {
    return this.hostId === null || memberId === this.hostId;
  }

  get #anyPlayerHere() {
    return this.round.order.some((id) => this.members.get(id).connected);
  }

  #log(kind, details = {}) {
    this.events = [...this.events, { n: ++this.lastEvent, kind, ...details }].slice(-EVENTS_KEPT);
  }

  #connected() {
    return [...this.members.values()].filter((member) => member.connected);
  }

  #deal() {
    const players = [...this.members.values()].filter((member) => this.#getsTiles(member));
    this.autoDealAt = null;
    this.#nextGame(players.length);
    const { round, starter } = Round.deal({ playerIds: players.map((member) => member.id), shuffle: this.shuffle });
    this.round = round;
    this.roundNumber++;
    this.phase = 'playing';
    this.result = null;
    for (const member of this.members.values()) member.ready = false;
    for (const member of players) member.everDealt = true;
    this.#log('dealt', starter);
    this.#startTurn();
  }

  /** Counts the game about to be dealt. A new match starts from the lobby, and after the last game of a match. */
  #nextGame(playerCount) {
    const fresh = this.phase === 'lobby' || this.match.over;
    if (fresh) for (const member of this.members.values()) Object.assign(member, { wins: 0, score: 0 });
    const game = fresh ? 1 : this.match.game + 1;
    // One round is as many games as there are players, so the length follows who is dealt in.
    this.match = { game, games: Math.max(game, this.settings.rounds * playerCount), over: false, winnerIds: [] };
  }

  /** After the last game: most games won, then most points. */
  #finishMatchIfLast() {
    if (this.match.game < this.match.games) return;
    const members = [...this.members.values()];
    const best = members.reduce((a, b) => (b.wins - a.wins || b.score - a.score) > 0 ? b : a);
    const winnerIds = members.filter((one) => one.wins === best.wins && one.score === best.score).map((one) => one.id);
    this.match = { ...this.match, over: true, winnerIds };
  }

  /** Deals if everyone here is ready, and never without the host. Somebody who just played, is away and hadn't said so is waited for a while. */
  #dealIfEveryoneIsReady() {
    if (this.phase !== 'roundOver') return;
    const here = this.#connected();
    const host = this.members.get(this.hostId);
    if (here.length < MIN_PLAYERS || !here.every((member) => member.ready) || (host && !host.ready)) {
      this.autoDealAt = null;
      return;
    }
    const awaited = [...this.members.values()].some((member) => !member.connected && !member.ready && this.round.racks.has(member.id));
    if (awaited) {
      this.autoDealAt ??= this.clock.now() + DEAL_WAIT;
      if (this.clock.now() < this.autoDealAt) return;
    }
    this.#deal();
  }

  #startTurn() {
    this.turnNumber++;
    this.heardAt = this.clock.now();
    this.turnClock.start(this.settings.turnSeconds);
    const player = this.members.get(this.round.currentId);
    if (!player.connected) this.turnClock.playerAway(player.missedTurn ? AWAY_TURN_AGAIN : AWAY_TURN);
    this.#pauseIfNobodyIsHere();
  }

  /** The clock stands still while nobody in the round is connected. Watchers don't count. */
  #pauseIfNobodyIsHere() {
    if (this.#anyPlayerHere) this.turnClock.resume();
    else this.turnClock.pause();
  }

  /** Runs `act` if this comes from the current player during this turn. Late messages do nothing. */
  #duringTurn(memberId, turn, act) {
    if (this.phase !== 'playing') return turn <= this.turnNumber ? null : refuse('NOT_NOW');
    if (turn !== this.turnNumber) return null;
    if (memberId !== this.round.currentId) return refuse('NOT_YOUR_TURN');
    this.heardAt = this.clock.now();
    return act();
  }

  /** Once the time shown is over, the table can't get worse any more: a tile put down just then would ruin a finished move. */
  #comesTooLate(board) {
    const { endsAt } = this.turnClock;
    return endsAt !== null && this.clock.now() > endsAt && this.round.outcome(board) < this.round.outcome();
  }

  #turnTimedOut() {
    const player = this.members.get(this.round.currentId);
    if (!player.connected) player.missedTurn = true;
    this.#log('timeout', { playerId: player.id, ...this.round.timeOut() });
    this.#finishTurn();
  }

  #finishTurn() {
    const reason = this.round.endReason;
    if (reason) {
      this.#finishRound(reason);
    } else {
      this.round.nextTurn();
      this.#startTurn();
    }
    this.#changed();
  }

  #finishRound(reason) {
    this.turnClock.stop();
    this.phase = 'roundOver';
    const { winnerId, deltas } = this.round.score();
    const order = this.round.order.slice();
    const players = order.map((id) => this.members.get(id));
    for (const player of players) player.score += deltas[player.id];
    this.members.get(winnerId).wins++;
    this.#finishMatchIfLast();
    this.result = {
      round: this.roundNumber,
      winnerId,
      reason,
      racks: Object.fromEntries(this.round.racks),
      deltas,
      order,
      names: Object.fromEntries(players.map(({ id, name }) => [id, name])),
      cups: Object.fromEntries(players.map(({ id, cup }) => [id, cup])),
      // How the match ended, for as long as anyone looks at it: people leave now, winners too.
      standings: this.match.over ? [...this.members.values()].map(({ id, name, cup, wins, score }) => ({ id, name, cup, wins, score })) : null,
    };
    this.#log('roundOver', { playerId: winnerId });
  }

  /** Too few players left: no scoring, back to the lobby. */
  #cancelRound() {
    this.turnClock.stop();
    this.phase = 'lobby';
    this.round = null;
    this.#log('cancelled');
  }

  #goesAway(member) {
    member.connected = false;
    member.awaySince = this.clock.now();
    if (this.phase !== 'playing') return;
    if (this.round.currentId === member.id) this.turnClock.playerAway(AWAY_TURN);
    this.#pauseIfNobodyIsHere();
  }

  /** `by` is who freed the seat, if somebody did. */
  #dropMember(member, by) {
    this.members.delete(member.id);
    if (!member.bot) this.freed = [...this.freed, member.token].slice(-FREED_KEPT);
    this.#log('left', { name: member.name, ...(by && { by }) });

    if (this.phase === 'playing' && this.round.racks.has(member.id)) {
      const wasTheirTurn = this.round.currentId === member.id;
      this.round.remove(member.id);
      if (this.round.order.length < MIN_PLAYERS) this.#cancelRound();
      else if (wasTheirTurn) this.#startTurn();
      else this.#pauseIfNobodyIsHere();
    } else if (this.phase === 'roundOver') {
      this.round.order = this.round.order.filter((id) => id !== member.id);
    }
  }

  /**
   * In the lobby, frees the seats of members who are away for too long. With nobody here all seats stay: whoever
   * opened a table may be busy sending the invite. rooms.js closes it in time.
   */
  #freeStaleSeats() {
    if (!this.anyoneConnected) return;
    const now = this.clock.now();
    for (const member of [...this.members.values()]) if (now >= this.#seatEndsAt(member)) this.#dropMember(member);
  }

  /** Somebody new wants to sit at a full table: a latecomer who never played and is away gives way. True if there was one. */
  #spareSeat() {
    if (this.phase === 'lobby') return false;
    const [spare] = [...this.members.values()]
      .filter((member) => !member.connected && !member.everDealt && member.id !== this.hostId && this.clock.now() >= member.awaySince + SEAT_SPARED)
      .sort((a, b) => a.awaySince - b.awaySince);
    if (spare) this.#dropMember(spare);
    return Boolean(spare);
  }
}
