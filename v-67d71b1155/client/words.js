// Everything the game says that depends on what is happening.

import { FIRST_MOVE_POINTS, buildDeck, parseTile, rackValue } from '../shared/rules.js';
import { MAX_NAME, TURN_SECONDS } from '../shared/table.js';
import { online } from './place.js';
import { mayJoin, readyPlan, turnStatus, unfinishedNote } from './turn.js';

const COLOR = { r: 'red', b: 'blue', k: 'black', o: 'orange' };

/** "Red 7", for labels. */
export function tileName(id) {
  const tile = parseTile(id);
  if (tile.joker) return 'Joker';
  const color = COLOR[tile.color];
  return `${color[0].toUpperCase()}${color.slice(1)} ${tile.num}`;
}

/** "an orange 8", for sentences. */
export function aTile(id) {
  const tile = parseTile(id);
  if (tile.joker) return 'a joker';
  return `${tile.color === 'o' ? 'an' : 'a'} ${COLOR[tile.color]} ${tile.num}`;
}

export const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

export function list(names) {
  if (names.length < 2) return names.join('');
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

export const signed = (n) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0');

export const players = {
  me: (state) => state.players.find((p) => p.id === state.you),
  get: (state, id) => state.players.find((p) => p.id === id),
  here: (state) => state.players.filter((p) => p.connected),
  bots: (state) => state.players.filter((p) => p.bot),
};

/** Under a friend's name during a game. */
export function seatWords({ connected, inRound, tileCount }) {
  if (!connected) return inRound ? `Away, ${tileCount}` : 'Away';
  return inRound ? count(tileCount, 'tile') : 'Next game';
}

const areAway = (names) => `${list(names)} ${names.length > 1 ? 'are' : 'is'} away`;

/** Who gets no tiles if they are dealt now, or null. */
export function awayWords(state) {
  const away = state.players.filter((p) => !p.getsTiles).map((p) => p.name);
  return away.length > 0 ? `${areAway(away)} and won’t get tiles.` : null;
}

/** Why the tiles can't be dealt yet. */
export function aloneWords(state) {
  const away = state.players.filter((p) => !p.connected).map((p) => p.name);
  return away.length > 0 ? `${areAway(away)}. You need two people to deal.` : 'Waiting for a friend to sit down.';
}

/** Why everyone is back in the lobby, or null: the game stopped, and nothing since then has pushed that out of the events. */
export function stoppedWords({ events, you, players: seated }) {
  const at = events.findLastIndex((e) => e.kind === 'cancelled');
  if (at < 0) return null;
  const left = events[at - 1];
  const why = left?.kind === 'left' ? `${leftWords(left, you, seated)}, so the` : 'The';
  return `${why} game stopped without a score. The next deal starts a new match.`;
}

function leftWords({ name, by }, you, seated) {
  if (!by) return `${name} left`;
  return `${by === you ? 'You' : seated.find((p) => p.id === by)?.name ?? 'Someone'} freed ${name}’s seat`;
}

/** When the game can't go on because of someone who isn't there, or null. Freeing a seat is the way out. */
export function stuckWords(state) {
  const playing = state.players.filter((p) => p.inRound);
  if (!playing.some((p) => p.connected)) {
    return `Everyone who was playing is away. ${playing.some((p) => p.canFree) ? 'Tap one of them to free the seat.' : 'You can free a seat after half a minute.'}`;
  }
  const actor = players.get(state, state.turn.playerId);
  return actor?.connected && actor.canFree ? `${actor.name} isn’t moving. Tap the cup to free the seat.` : null;
}

/** When the seat of someone who is away can be freed, as the server sees it. */
export function whenFreeWords(state, player) {
  const watching = state.phase === 'playing' && player.inRound && !players.me(state).inRound;
  return watching && state.players.some((p) => p.inRound && p.connected)
    ? 'Only someone who plays in this game can free the seat now.'
    : 'You can free the seat when they have been away for half a minute.';
}

/** Why this player won when the pile ran out. With equal racks that isn't plain from the scores. */
export function pileRanOutWords({ winnerId, racks, names, order }, you, when = '') {
  const name = (id) => (id === you ? 'you' : names[id]);
  const least = rackValue(racks[winnerId]);
  const level = order.filter((id) => id !== winnerId && rackValue(racks[id]) === least);
  if (level.length === 0) return `The pile ran out${when}, and ${name(winnerId)} had the fewest points left: ${least}.`;
  const fewer = level.every((id) => racks[id].length > racks[winnerId].length);
  const who = list([winnerId === you ? 'You' : names[winnerId], ...level.map(name)]);
  return `The pile ran out${when}. ${who} ${level.length > 1 ? 'each' : 'both'} had ${count(least, 'point')} left, `
    + `but ${name(winnerId)} ${fewer ? 'had fewer tiles' : 'came first in turn order'}.`;
}

export function deckWords(playerCount) {
  const deck = buildDeck(playerCount);
  return { tiles: deck.length, jokers: deck.filter((id) => id[0] === 'J').length };
}

const TURN_NAMES = { 30: ['30 s', '30 seconds'], 60: ['60 s', '60 seconds'], 120: ['2 min', '2 minutes'], 0: ['None', 'No time limit'] };
export const TURN_CHOICES = TURN_SECONDS.map((seconds) => ({ value: seconds, short: TURN_NAMES[seconds][0], long: TURN_NAMES[seconds][1] }));
export const turnWords = (seconds) => TURN_NAMES[seconds][1];

export const LEVELS = { easy: 'Easy', medium: 'Medium', hard: 'Hard' }; // how well bots play

/** "Game 2 of 4" */
export const gameWords = ({ game, games }) => `Game ${game} of ${games}`;

/** Where someone who isn't playing yet comes in. After the last game a new count starts. */
export const nextGameWords = ({ game, games }) => (game < games ? `game ${game + 1}` : 'the next game');

/** "1 round, 4 games": a round is one game for each player. */
export const roundWords = (rounds, playerCount) => `${count(rounds, 'round')}, ${count(rounds * playerCount, 'game')}`;

// Online the host can also free the seat of someone who is there.
const SEAT_FREED = `Your seat was freed${online ? '' : ' while you were away'}. Sit down again to get a new one.`;

const ERRORS = {
  ROOM_FULL: 'That table is full. Six is the most. If a friend there is away, someone at the table can free that seat.',
  BAD_NAME: `That name won’t work. Use 1 to ${MAX_NAME} characters.`,
  TOO_FAST: 'Too many tries. Wait a minute, then try again.',
  TOO_MANY_TABLES: 'Too many tables were started just now. Try again in ten minutes.',
  SEAT_GONE: SEAT_FREED,
  NOT_IN_ROOM: SEAT_FREED,
  NEED_PLAYERS: 'You need two people at the table to deal.',
  BAD_SET: 'One set on the table isn’t finished.',
  FIRST_MOVE_TOO_LOW: `A first move needs ${FIRST_MOVE_POINTS} points.`,
  FIRST_MOVE_TOUCHED_TABLE: 'Make your first move with your own tiles only.',
  JOKER_NEEDS_NEW_SET: 'A joker from the table has to go into a new set.',
  NO_TILES_PLAYED: 'Play at least one tile, or draw.',
  NO_LINE: 'Can’t reach the table right now. Check your connection and try again.',
};

export function errorText(code, tableCode) {
  if (code === 'NO_ROOM') return `No table has the code ${tableCode}. Check it with your friend.`;
  return ERRORS[code] ?? 'That didn’t work. Try again.';
}

// Nobody can find anybody at the moment. That can be this network, or all the places where friends find each other.
const UNREACHABLE = 'Can’t look for the table right now. Try another network.';
const oldHostWords = (hostName) => `${hostName ?? 'Your friend'}’s page is out of date. Ask them to load it again.`;

/** To the host. Friends who are at the table already don't need to find it, so it only matters while somebody may still come. */
const nobodyFindsUs = ({ hosting, unreachable, state }) => hosting && unreachable
  && (state.phase === 'lobby' || state.players.some((p) => !p.connected));

/**
 * What is wrong with the line to the table, or null. Takes `game.view`. `long`: it has been so for a minute, and then
 * it is probably not the player's own connection.
 */
export function lineWords(view, long = false) {
  const { line, hosting, hostName, waitingForHost, hostLongGone, offline, outdated, unreachable } = view;
  if (hosting && offline) return 'You are offline. Your friends can’t reach the table.';
  if (line === 'up' && nobodyFindsUs(view)) return 'Friends can’t find this table right now. Try another network.';
  if (line === 'up' && !waitingForHost) return null;
  if (offline) return 'You are offline.';
  if (outdated === 'friend') return oldHostWords(hostName);
  if (waitingForHost && unreachable) return UNREACHABLE;
  if (hostLongGone) return `Still waiting for ${hostName ?? 'the host'}, who may have closed the table.`;
  if (waitingForHost) return hostName ? `Waiting for ${hostName}, who hosts this table.` : 'Waiting for the host of this table.';
  if (!long) return 'Connection lost. Getting you back.';
  return view.online
    ? 'Still no connection. This page keeps trying.'
    : 'Still no connection. The computer that runs the game may be off.';
}

/** While the seat I had is looked for. */
export function returningWords({ line, hostName, waitingForHost, hostLongGone, offline, outdated, unreachable, level }) {
  if (level) return 'One moment.';
  if (offline) return 'You are offline. You get your seat back when you have a connection.';
  if (outdated === 'friend') return oldHostWords(hostName);
  if (waitingForHost && unreachable) return `${UNREACHABLE} This page keeps trying.`;
  if (hostLongGone) return `Still waiting for ${hostName ?? 'the host'}, who may have closed the table. If not, your seat is still there.`;
  if (waitingForHost) return `Waiting for ${hostName ?? 'the host'} to open Rumi again. Your seat is kept.`;
  return line === 'down' ? 'Can’t reach the table yet. Trying again.' : 'Finding your seat.';
}

/** Online, while the table for a code is looked for. Its host may just be sending the invite, so that can take a while. */
export function searchingWords({ code, searching, hostName, offline, outdated, unreachable }) {
  const title = searching === 'long' ? `No answer from table ${code} yet` : `Finding table ${code}`;
  if (offline) return { title, line: 'You are offline. This page goes on when you have a connection.' };
  if (outdated === 'friend') return { title, line: oldHostWords(hostName) };
  if (unreachable) return { title, line: `${UNREACHABLE} This page keeps trying.` };
  return {
    title,
    line: searching === 'long'
      ? 'Check the code, or ask your friend to open Rumi again. This page keeps trying.'
      : 'This can take a few seconds.',
  };
}

/** While my seat is given up. */
export function leavingWords({ line, hostName, waitingForHost }) {
  if (waitingForHost) return `${hostName ?? 'The host'} isn’t here right now. Your seat is given up when the table is open again, so keep this page open. If you go to the start, you keep your seat.`;
  return line === 'up' ? 'One moment.' : 'There is no connection right now. Your seat is given up when the connection is back, so keep this page open. If you go to the start, you keep your seat.';
}

/** Why a table is closed. `closedBy`: the host who left it, if that was why. */
export function closedWords(view) {
  if (view.level) return `${view.failed ? 'Something went wrong inside it.' : 'It could not be opened any more.'} Its scores are gone too.`;
  const why = view.closedBy ? `${view.closedBy} closed the table.`
    : view.failed ? 'Something went wrong inside it.'
    : view.online ? 'Its host left, or nobody came back to it for a while.'
    : 'Everyone left it for a while, or Rumi was restarted.';
  return `${why} Its scores are gone too.`;
}

/** Why a tile can't go where the player tried to put it. */
export const REFUSED = {
  NOT_YOUR_TURN: 'Wait for your turn. You can arrange your tiles now.',
  FIRST_MOVE: 'Your first move uses only your own tiles. Make new sets.',
  TABLE_TILE: 'Tiles from the table stay on the table.',
};

const MOVES = ['played', 'drew', 'passed', 'timeout'];

/** One short line for something that happened, or null if it needs no words. */
export function eventText(event, state) {
  if (state.phase !== 'playing' && MOVES.includes(event.kind)) return null; // the screen says how the game ended
  const mine = event.playerId === state.you;
  const who = mine ? 'You' : players.get(state, event.playerId)?.name ?? 'Someone';
  const withBots = players.bots(state).length > 0; // they come and go when I choose how many there are
  switch (event.kind) {
    case 'joined': return mine || withBots ? null : `${event.name} sat down`;
    case 'left': return withBots ? null : event.by ? leftWords(event, state.you, state.players) : `${event.name} left the table`;
    case 'settings': return mine ? null : `${who} changed ${settingWords(event)}`;
    case 'dealt': return `${who} drew the highest tile, ${event.num}, and ${mine ? 'start' : 'starts'}`;
    case 'played':
      if (mine) return null;
      return event.first ? `${who} made a first move` : `${who} played ${count(event.count, 'tile')}`;
    case 'drew':
      if (!mine) return `${who} drew ${event.count === 1 ? 'a tile' : count(event.count, 'tile')}`;
      return state.drew.length === 1 ? `You drew ${aTile(state.drew[0])}` : 'You drew a tile';
    case 'passed': return `${who} passed`;
    case 'timeout': return `Time ran out. ${timeoutText(event, who, mine)}`;
    default: return null; // also 'cancelled': the lobby says why everyone is back there
  }
}

const settingWords = ({ turnSeconds, rounds }) => list([
  ...(turnSeconds === undefined ? [] : [`the time per turn: ${turnWords(turnSeconds).toLowerCase()}`]),
  ...(rounds === undefined ? [] : [`the length of the match: ${count(rounds, 'round')}`]),
]);

function timeoutText({ outcome, count: n }, who, mine) {
  if (outcome === 'played') return mine ? 'Your tiles stay on the table.' : `${who} played ${count(n, 'tile')}.`;
  if (outcome === 'passed') return `${who} passed.`;
  if (n === 0) return mine ? 'The table is as it was. The pile is empty, so you passed.' : `${who} passed.`;
  const drew = `${who} drew ${n === 1 ? 'a tile' : count(n, 'tile')}.`;
  return outcome === 'reverted' && mine ? `The table is as it was, and you drew ${count(n, 'tile')}.` : drew;
}

/** The tiles a friend has just put down, for whoever listens to the page: the marks around them can't be heard. */
export function laidWords({ laid, laidBy, you, players: seated }) {
  if (!laid?.length || laidBy === you) return null;
  return `${seated.find((p) => p.id === laidBy)?.name ?? 'Someone'} put down ${list(laid.map(tileName))}`;
}

/** What the current player is doing, from two versions of their table. */
export function activityText(name, before, after) {
  const old = new Set((before ?? []).flatMap((s) => s.tiles));
  const now = after.flatMap((s) => s.tiles);
  const added = now.filter((id) => !old.has(id));
  if (added.length === 1) return `${name} is adding ${aTile(added[0])}`;
  if (added.length > 1) return `${name} is laying down ${count(added.length, 'tile')}`;
  return now.length < old.size ? `${name} is taking tiles back` : `${name} is moving tiles`;
}

/** Heading and line above the rack while it's my turn. `lastPass`: everyone else has passed. */
export function myTurnWords(turn, poolCount, selected, lastPass = false) {
  const status = turnStatus(turn);
  const open = status.unfinished.length;
  const marked = open + (status.misplaced === null ? 0 : 1); // the red frames on the table
  if (selected > 0) {
    const canJoin = turn.sets.some((s) => mayJoin(turn, s.id));
    return { title: 'Your turn', line: canJoin ? 'Now tap a set, or the cloth for a new set.' : 'Now tap the cloth to make a new set.' };
  }
  const { length: loose } = status.freeJokers;
  if (loose > 0 && loose === open) {
    return loose === 1
      ? { title: 'The joker is free', line: 'It has to go in a new set. Add two tiles.' }
      : { title: `${loose} jokers are free`, line: 'They have to go in new sets. Add tiles.' };
  }
  if (open > 0) {
    const [first] = turn.sets.filter((s) => s.id === status.unfinished[0]);
    return {
      title: marked === 1 ? 'One set isn’t finished' : `${marked} sets aren’t finished`,
      line: marked === 1 ? `${unfinishedNote(first.tiles)}. Finish it or undo.` : 'Finish them or put all back.',
    };
  }
  if (status.misplaced) {
    return { title: 'The joker can’t stay there', line: 'Free joker: it has to go in a new set.' };
  }
  if (status.played > 0 && !status.canEnd) {
    return { title: 'Your turn', line: `${count(status.points, 'point')} so far. A first move needs ${FIRST_MOVE_POINTS}.` };
  }
  if (status.played > 0) {
    if (status.played === turn.rack.length) return { title: 'Your turn', line: 'All tiles down. End your turn and call “Rumi!”' };
    const points = turn.opened ? '' : `, ${status.points} points`;
    return { title: 'Your turn', line: `${count(status.played, 'tile')} played${points}. Keep going or end your turn.` };
  }
  if (status.changed) {
    return { title: 'Your turn', line: `Nothing played yet. ${poolCount > 0 ? 'Drawing' : 'Passing'} undoes your moves.` };
  }
  if (lastPass) return { title: 'Your turn', line: 'Everyone else has passed. If you pass too, the game ends.' };
  if (!turn.opened) return { title: 'Your turn', line: `Lay down ${FIRST_MOVE_POINTS} points from your rack, or ${poolCount > 0 ? 'draw' : 'pass'}.` };
  return { title: 'Your turn', line: poolCount > 0 ? 'Play a tile or draw one.' : 'The pile is empty. Play a tile or pass.' };
}

function whenIPlay(state) {
  const { order } = state;
  const steps = (order.indexOf(state.you) - order.indexOf(state.turn.playerId) + order.length) % order.length;
  if (steps === 1) return 'You’re next';
  if (steps === 2) {
    const next = order[(order.indexOf(state.you) - 1 + order.length) % order.length];
    return `You’re next after ${players.get(state, next)?.name ?? 'them'}`;
  }
  return `You play in ${steps} turns`;
}

/** Heading and line above the rack while someone else plays. `check` puts a tick in front. */
export function theirTurnWords(state, hand, armed) {
  const opened = players.me(state).opened;
  const plan = readyPlan(hand, opened);
  const title = whenIPlay(state);
  if (armed) return { title, line: 'The marked sets go down when your turn starts.', check: true };
  if (!opened) {
    if (plan.points === 0) return { title, line: `Arrange your tiles in sets. You need ${FIRST_MOVE_POINTS} points.` };
    return { title, line: `${count(plan.points, 'point')}. A first move needs ${FIRST_MOVE_POINTS}.`, check: plan.playable };
  }
  if (plan.playable) return { title, line: `${count(plan.groups.length, 'set')} ready to play.`, check: true };
  return { title, line: 'Arrange your tiles while you wait.' };
}
