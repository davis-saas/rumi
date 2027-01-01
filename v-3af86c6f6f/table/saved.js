// Checks a saved table before it is used again. It lay in the browser's storage, where it can be cut off, old or foreign.

import { MAX_PLAYERS, MIN_PLAYERS, analyzeSet, buildDeck, checkTiles } from '../shared/rules.js';
import { CLOTHS, CODE_LETTERS, CUPS, ROUNDS, TURN_SECONDS } from '../shared/table.js';
import { readBoard } from './messages.js';
import { cleanName } from './names.js';

export const FORMAT = 1; // raise it when what Room.save() writes changes: older tables are dropped then

const EVERY_TILE = new Set(buildDeck(MAX_PLAYERS));

const isText = (value) => typeof value === 'string';
const isYesNo = (value) => typeof value === 'boolean';
const isObject = (value) => value !== null && typeof value === 'object';
const isCount = (value) => Number.isSafeInteger(value) && value >= 0;
const isMoment = Number.isFinite;
const isId = (value) => isText(value) && /^p[1-9]\d*$/.test(value);
const isTile = (value) => EVERY_TILE.has(value);
const isBoard = (value) => readBoard(value)?.every(({ tiles }) => analyzeSet(tiles)) ?? false;
const oneOf = (list) => (value) => list.includes(value);
const nullOr = (fits) => (value) => value === null || fits(value);
const orMissing = (fits) => (value) => value === undefined || fits(value); // tables saved by an older version don't have it
const listOf = (fits) => (value) => Array.isArray(value) && value.every(fits);
const byId = (fits) => listOf((pair) => Array.isArray(pair) && pair.length === 2 && isId(pair[0]) && fits(pair[1]));
const shape = (fields) => (value) => isObject(value) && Object.entries(fields).every(([name, fits]) => fits(value[name]));

const isTable = shape({
  format: oneOf([FORMAT]),
  code: (value) => isText(value) && value.length === 4 && [...value].every((letter) => CODE_LETTERS.includes(letter)),
  now: isMoment,
  hostId: nullOr(isId),
  members: listOf(shape({
    id: isId,
    token: (value) => isText(value) && value !== '',
    name: (value) => isText(value) && cleanName(value) !== null,
    cup: oneOf(CUPS),
    connected: isYesNo,
    awaySince: nullOr(isMoment),
    missedTurn: isYesNo,
    everDealt: isYesNo,
    wins: isCount,
    score: Number.isSafeInteger,
    ready: isYesNo,
    bot: (value) => value === undefined || value === true,
    joinId: orMissing(isText),
    visitor: orMissing(isText),
  })),
  freed: orMissing(listOf(isText)),
  barred: orMissing(listOf(isText)),
  lastMember: isCount,
  phase: oneOf(['lobby', 'playing', 'roundOver']),
  settings: shape({ turnSeconds: oneOf(TURN_SECONDS), rounds: oneOf(ROUNDS), cloth: oneOf(CLOTHS), open: orMissing(isYesNo) }),
  match: shape({ game: isCount, games: isCount, over: isYesNo, winnerIds: listOf(isId) }),
  round: nullOr(shape({
    order: listOf(isId),
    currentId: isId,
    racks: byId(listOf(isTile)),
    pool: listOf(isTile),
    board: isBoard,
    draft: nullOr((value) => readBoard(value) !== null),
    drew: byId(listOf(isTile)),
    laid: listOf(isTile),
    laidBy: nullOr(isId),
    opened: listOf(isId),
    passed: listOf(isId),
  })),
  roundNumber: isCount,
  turnNumber: isCount,
  result: nullOr(shape({
    round: isCount,
    winnerId: isId,
    reason: oneOf(['out', 'stuck']),
    racks: isObject,
    deltas: isObject,
    order: listOf(isId),
    names: isObject,
    cups: isObject,
    standings: nullOr(listOf(shape({ id: isId, name: isText, cup: oneOf(CUPS), wins: isCount, score: Number.isSafeInteger }))),
  })),
  events: listOf((event) => shape({ n: isCount, kind: isText })(event) && Object.values(event).every((value) => !isObject(value))),
  lastEvent: isCount,
  version: isCount,
  turnClock: shape({ deadline: nullOr(isMoment), due: nullOr(isMoment), graceGiven: isYesNo, pausedAt: nullOr(isMoment) }),
  heardAt: isMoment,
  occupiedAt: isMoment,
});

const tilesOf = (board) => board.map((set) => set.tiles);
const noneTwice = (items) => new Set(items).size === items.length;
const inOneLine = (tiles) => tiles.slice().sort().join();

function membersFit({ members, lastMember, hostId }) {
  const ids = members.map((member) => member.id);
  return members.length > 0 && members.length <= MAX_PLAYERS
    && ['id', 'cup', 'token'].every((what) => noneTwice(members.map((member) => member[what])))
    && ids.every((id) => Number(id.slice(1)) <= lastMember)
    && members.every(({ connected, awaySince }) => connected === (awaySince === null))
    && (hostId === null || ids.includes(hostId));
}

/** The tiles in play are exactly a deck, and the players those who hold them. */
function roundFits({ phase, members, round, result }) {
  if (phase === 'lobby') return round === null && result === null;
  if (round === null) return false;
  const { order, racks, pool, board, draft, currentId } = round;
  const tiles = inOneLine([...pool, ...racks.flatMap(([, rack]) => rack), ...tilesOf(board).flat()]);
  if (![MIN_PLAYERS, MAX_PLAYERS].some((players) => inOneLine(buildDeck(players)) === tiles)) return false;

  const holders = racks.map(([id]) => id);
  const isHere = (id) => holders.includes(id) && members.some((member) => member.id === id);
  if (!noneTwice(holders) || !noneTwice(order) || !order.every(isHere)) return false;
  if (phase === 'roundOver') return draft === null && result !== null && resultFits(result, holders);
  const rack = racks.find(([id]) => id === currentId)?.[1];
  return result === null && order.length >= MIN_PLAYERS && order.length === holders.length && order.includes(currentId)
    && (draft === null || checkTiles({ before: tilesOf(board), after: tilesOf(draft), rack }).ok);
}

/** Who left since then is still named here, and still has a rack in the round. */
function resultFits({ order, winnerId, racks, deltas, names, cups }, holders) {
  return order.length === holders.length && noneTwice(order) && order.includes(winnerId) && order.every((id) => holders.includes(id)
    && listOf(isTile)(racks[id]) && Number.isSafeInteger(deltas[id]) && isText(names[id]) && CUPS.includes(cups[id]));
}

/** Whether this is what Room.save() wrote, whole and undamaged. */
export const isSavedTable = (saved) => isTable(saved) && membersFit(saved) && roundFits(saved);
