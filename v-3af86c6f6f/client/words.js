// What the game says, depending on what is happening. How it is said is in client/text/, once for each language.

import { MAX_PLAYERS, MIN_PLAYERS, buildDeck, parseTile, rackValue } from '../shared/rules.js';
import { TURN_SECONDS } from '../shared/table.js';
import { t } from './language.js';
import { online } from './place.js';
import { mayJoin, readyPlan, turnStatus, unfinishedNote } from './turn.js';

/** "Red 7", for labels. */
export const tileName = (id) => t.tile.name(parseTile(id));

export const signed = (n) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0');

export const players = {
  me: (state) => state.players.find((p) => p.id === state.you),
  get: (state, id) => state.players.find((p) => p.id === id),
  here: (state) => state.players.filter((p) => p.connected),
  bots: (state) => state.players.filter((p) => p.bot),
  /** The host, or null on a server, which has none. */
  host: (state) => state.players.find((p) => p.id === state.host) ?? null,
  /** Whether I may start a game and change the settings. Without a host everyone may. */
  iLead: (state) => state.host === null || state.host === state.you,
};

/** The name of a player, or null for the one who reads this: the texts then say "You". */
const whoIs = (id, you, seated) => (id === you ? null : seated.find((p) => p.id === id)?.name ?? t.common.someone);

/** Under a friend's name during a game. */
export function seatWords({ connected, inRound, tileCount }) {
  if (!connected) return inRound ? t.play.awayTiles(tileCount) : t.common.away;
  return inRound ? t.play.tiles(tileCount) : t.play.nextGame;
}

/** Who gets no tiles if they are dealt now, or null. */
export function awayWords(state) {
  const away = state.players.filter((p) => !p.getsTiles).map((p) => p.name);
  return away.length > 0 ? t.lobby.awayNoTiles(away) : null;
}

/** Why the tiles can't be dealt yet. */
export function aloneWords(state) {
  const away = state.players.filter((p) => !p.connected).map((p) => p.name);
  return away.length > 0 ? t.lobby.awayAlone(away) : t.lobby.waiting;
}

/** Why everyone is back in the lobby, or null: the game stopped, and nothing since then has pushed that out of the events. */
export function stoppedWords({ events, you, players: seated }) {
  const at = events.findLastIndex((e) => e.kind === 'cancelled');
  if (at < 0) return null;
  const left = events[at - 1];
  if (left?.kind !== 'left') return t.lobby.stopped;
  return left.by ? t.lobby.stoppedFreed(whoIs(left.by, you, seated), left.name) : t.lobby.stoppedLeft(left.name);
}

/** When the game can't go on because of someone who isn't there, or null. Freeing a seat is the way out. */
export function stuckWords(state) {
  const playing = state.players.filter((p) => p.inRound);
  if (!playing.some((p) => p.connected)) return playing.some((p) => p.canFree) ? t.stuck.allAwayTap : t.stuck.allAway;
  const actor = players.get(state, state.turn.playerId);
  return actor?.connected && actor.canFree ? t.stuck.notMoving(actor.name) : null;
}

/** When the seat of someone who is away can be freed, as the server sees it. */
export function whenFreeWords(state, player) {
  const watching = state.phase === 'playing' && player.inRound && !players.me(state).inRound;
  return watching && state.players.some((p) => p.inRound && p.connected) ? t.away.onlyPlayers : t.away.afterHalfMinute;
}

/** Why this player won when the pile ran out. With equal racks that isn't plain from the scores. `last`: in the last game of the match. */
export function pileRanOutWords({ winnerId, racks, names, order }, you, last = false) {
  const name = (id) => (id === you ? null : names[id]);
  const who = name(winnerId);
  const worth = rackValue(racks[winnerId]);
  const level = order.filter((id) => id !== winnerId && rackValue(racks[id]) === worth);
  if (level.length === 0) return t.over.pileOut({ who, worth, last });
  const fewer = level.every((id) => racks[id].length > racks[winnerId].length);
  return t.over.pileOutEqual({ who, others: level.map(name), worth, fewer, last });
}

export function deckOf(playerCount) {
  const deck = buildDeck(playerCount);
  return { tiles: deck.length, jokers: deck.filter((id) => id[0] === 'J').length };
}

export const turnChoices = () => TURN_SECONDS.map((seconds) => ({ value: seconds, short: t.settings.timeShort[seconds], long: t.settings.timeLong[seconds] }));

export const LEVELS = ['easy', 'medium', 'hard']; // how well bots play

/** "Game 2 of 4" */
export const gameWords = ({ game, games }) => t.common.gameOf(game, games);

/** The number of the game in which someone who isn't playing yet comes in, or null: after the last game a new count starts. */
export const nextGame = ({ game, games }) => (game < games ? game + 1 : null);

/** "1 round, 4 games": a round is one game for each player. */
export const roundWords = (rounds, playerCount) => t.settings.roundsNote(rounds, rounds * playerCount);

export function errorText(code, tableCode) {
  if (code === 'NO_ROOM') return t.errors.NO_ROOM(tableCode);
  // Online the host can also free the seat of someone who is there.
  if (code === 'SEAT_GONE' || code === 'NOT_IN_ROOM') return online ? t.errors.seatFreed : t.errors.seatFreedAway;
  return t.errors[code] ?? t.errors.other;
}

/** To the host. Friends who are at the table already don't need to find it, so it only matters while somebody may still come. */
const nobodyFindsUs = ({ hosting, unreachable, state }) => hosting && unreachable
  && (state.phase === 'lobby' || state.players.some((p) => !p.connected));

/**
 * What is wrong with the line to the table, or null. Takes `game.view`. `long`: it has been so for a minute, and then
 * it is probably not the player's own connection.
 */
export function lineWords(view, long = false) {
  const { line, hosting, hostName, waitingForHost, hostLongGone, offline, outdated, unreachable } = view;
  if (hosting && offline) return t.line.hostOffline;
  if (line === 'up' && nobodyFindsUs(view)) return t.line.hostUnfound;
  if (line === 'up' && !waitingForHost) return null;
  if (offline) return t.line.offline;
  if (outdated === 'friend') return t.line.friendOutdated(hostName);
  // Nobody can find anybody at the moment. That can be this network, or all the places where friends find each other.
  if (waitingForHost && unreachable) return t.line.unreachable;
  if (hostLongGone) return t.line.hostGone(hostName);
  if (waitingForHost) return t.line.waitingForHost(hostName);
  if (!long) return t.line.lost;
  return view.online ? t.line.lostLong : t.line.lostLongHome;
}

/** While the seat I had is looked for. */
export function returningWords({ line, hostName, waitingForHost, hostLongGone, offline, outdated, unreachable, level }) {
  if (level) return t.way.moment;
  if (offline) return t.way.seatWhenOnline;
  if (outdated === 'friend') return t.line.friendOutdated(hostName);
  if (waitingForHost && unreachable) return t.line.unreachableTrying;
  if (hostLongGone) return t.way.seatMaybe(hostName);
  if (waitingForHost) return t.way.seatKept(hostName);
  return line === 'down' ? t.way.noTableYet : t.way.findingSeat;
}

/** Online, while the table for a code is looked for. Its host may just be sending the invite, so that can take a while. */
export function searchingWords({ code, searching, listed, hostName, offline, outdated, unreachable }) {
  const long = searching === 'long';
  const title = long ? t.way.noAnswer(code) : t.way.findingTable(code);
  if (offline) return { title, line: t.way.goesOnOnline };
  if (outdated === 'friend') return { title, line: t.line.friendOutdated(hostName) };
  if (unreachable) return { title, line: t.line.unreachableTrying };
  return { title, line: !long ? t.way.fewSeconds : listed ? t.way.pickAnother : t.way.checkCode };
}

/** While my seat is given up. */
export function leavingWords({ line, hostName, waitingForHost }) {
  if (waitingForHost) return t.way.leavingHostGone(hostName);
  return line === 'up' ? t.way.moment : t.way.leavingNoLine;
}

/** Why a table is closed. `closedBy`: the host who left it, if that was why. */
export function closedWords({ level, failed, closedBy, online: onTheWeb }) {
  if (level) return failed ? t.way.gameBroken : t.way.gameLost;
  if (closedBy) return t.way.closedByHost(closedBy);
  if (failed) return t.way.tableBroken;
  return onTheWeb ? t.way.hostLeft : t.way.everyoneLeft;
}

const MOVES = ['played', 'drew', 'passed', 'timeout'];

const jokersIn = (tiles) => tiles.filter((id) => parseTile(id).joker).length;

/** How many of the tiles that this event is about were jokers. The table only says which tiles they were for the latest move. */
function jokersPlayed(event, { events, laid, laidBy }) {
  return laidBy === event.playerId && events.findLast(({ kind }) => MOVES.includes(kind))?.n === event.n ? jokersIn(laid) : 0;
}

/**
 * Where the jokers were when the game ended: { table, racks, pile }. All tiles together say how large the deck was, also
 * if somebody left.
 */
export function jokerPlaces({ board, poolCount, result }) {
  const onTable = board.flatMap((set) => set.tiles);
  const onRacks = Object.values(result.racks).flat();
  const all = onTable.length + onRacks.length + poolCount;
  const { jokers } = [MIN_PLAYERS, MAX_PLAYERS].map(deckOf).find(({ tiles }) => tiles >= all) ?? deckOf(MAX_PLAYERS);
  const [table, racks] = [jokersIn(onTable), jokersIn(onRacks)];
  return { table, racks, pile: Math.max(0, jokers - table - racks) };
}

/** One short line for something that happened, or null if it needs no words. */
export function eventText(event, state) {
  if (state.phase !== 'playing' && MOVES.includes(event.kind)) return null; // the screen says how the game ended
  const { you, players: seated } = state;
  const { name, by, count: n } = event;
  const who = whoIs(event.playerId, you, seated);
  const mine = who === null;
  const withBots = players.bots(state).length > 0; // they come and go when I choose how many there are
  switch (event.kind) {
    case 'joined': return mine || withBots ? null : t.news.joined(name);
    case 'left': return withBots ? null : by ? t.news.freed(whoIs(by, you, seated), name) : t.news.left(name);
    case 'settings': return mine ? null : t.news.changed({ name: who, seconds: event.turnSeconds, rounds: event.rounds });
    case 'dealt': return t.news.starts(who, event.num);
    case 'played':
      if (mine) return null;
      return event.first ? t.news.firstMove(who) : t.news.played(who, n, jokersPlayed(event, state));
    case 'drew':
      if (!mine) return t.news.drew(who, n);
      return state.drew.length === 1 ? t.news.youDrew(parseTile(state.drew[0])) : t.news.youDrewOne;
    case 'passed': return t.news.passed(who);
    case 'timeout': return timeoutText(event, who, jokersPlayed(event, state));
    default: return null; // also 'cancelled': the lobby says why everyone is back there
  }
}

function timeoutText({ outcome, count: n }, who, jokers) {
  const mine = who === null;
  if (outcome === 'played') return mine ? t.news.timeStay : t.news.timePlayed(who, n, jokers);
  if (outcome === 'passed') return t.news.timePassed(who);
  if (n === 0) return mine ? t.news.timeBackPassed : t.news.timePassed(who);
  return outcome === 'reverted' && mine ? t.news.timeBackDrew(n) : t.news.timeDrew(who, n);
}

/** The tiles a friend has just put down, for whoever listens to the page: the marks around them can't be heard. */
export function laidWords({ laid, laidBy, you, players: seated }) {
  if (!laid?.length || laidBy === you) return null;
  return t.news.putDown(whoIs(laidBy, you, seated), laid.map(parseTile));
}

/** What the current player is doing, from two versions of their table. */
export function activityText(name, before, after) {
  const old = new Set((before ?? []).flatMap((s) => s.tiles));
  const now = after.flatMap((s) => s.tiles);
  const added = now.filter((id) => !old.has(id));
  if (added.length === 1) return t.activity.adding(name, parseTile(added[0]));
  if (added.length > 1) return t.activity.laying(name, added.length, jokersIn(added));
  return now.length < old.size ? t.activity.takingBack(name) : t.activity.moving(name);
}

/** Heading and line above the rack while it's my turn. `lastPass`: everyone else has passed. */
export function myTurnWords(turn, poolCount, selected, lastPass = false) {
  const { title } = t.turn;
  const status = turnStatus(turn);
  const open = status.unfinished.length; // the red frames on the table
  if (selected > 0) return { title, line: turn.sets.some((s) => mayJoin(turn, s.id)) ? t.turn.tapSet : t.turn.tapCloth };

  const { length: loose } = status.freeJokers;
  if (loose > 0 && loose === open) {
    return loose === 1
      ? { title: t.turn.jokerFree, line: t.turn.jokerFreeLine }
      : { title: t.turn.jokersFree(loose), line: t.turn.jokersFreeLine };
  }
  if (open > 0) {
    const [first] = turn.sets.filter((s) => s.id === status.unfinished[0]);
    return { title: t.turn.unfinished(open), line: open === 1 ? t.turn.finishOne(unfinishedNote(first.tiles)) : t.turn.finishAll };
  }

  if (status.played > 0 && !status.canEnd) return { title, line: t.turn.pointsSoFar(status.points) };
  if (status.played > 0) {
    if (status.played === turn.rack.length) return { title, line: t.turn.allDown };
    return { title, line: turn.opened ? t.turn.played(status.played) : t.turn.playedFirst(status.played, status.points) };
  }
  if (status.changed) return { title, line: poolCount > 0 ? t.turn.drawingUndoes : t.turn.passingUndoes };
  if (lastPass) return { title, line: t.turn.lastPass };
  if (!turn.opened) return { title, line: poolCount > 0 ? t.turn.firstOrDraw : t.turn.firstOrPass };
  return { title, line: poolCount > 0 ? t.turn.playOrDraw : t.turn.playOrPass };
}

function whenIPlay(state) {
  const { order } = state;
  const steps = (order.indexOf(state.you) - order.indexOf(state.turn.playerId) + order.length) % order.length;
  if (steps === 1) return t.wait.next;
  if (steps === 2) {
    const next = order[(order.indexOf(state.you) - 1 + order.length) % order.length];
    return t.wait.nextAfter(players.get(state, next)?.name ?? null);
  }
  return t.wait.inTurns(steps);
}

/** Heading and line above the rack while someone else plays. `check` puts a tick in front. */
export function theirTurnWords(state, hand, armed) {
  const opened = players.me(state).opened;
  const plan = readyPlan(hand, opened);
  const title = whenIPlay(state);
  if (armed) return { title, line: t.wait.armed, check: true };
  if (!opened) {
    if (plan.points === 0) return { title, line: t.wait.arrangeFirst };
    return { title, line: t.wait.points(plan.points), check: plan.playable };
  }
  if (plan.playable) return { title, line: t.wait.ready(plan.groups.length), check: true };
  return { title, line: t.wait.arrange };
}
