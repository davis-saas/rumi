// The player's own work in progress during their turn. Pure functions: every change returns a new turn.
//
// A turn is { n, round, board, rack, opened, sets, past }.
//   board  the table when the turn began, [{ id, tiles }]
//   rack   the player's tiles when the turn began (tiles already laid down are still listed here)
//   sets   the table as the player has it now
//   past   earlier versions of `sets`, for undo

import {
  FIRST_MOVE_POINTS, analyzeSet, normalizeSet, parseTile, placeTile, readySets, validateTurn,
} from '../shared/rules.js';
import { t as text } from './language.js';

const tilesOf = (sets) => sets.map((s) => s.tiles);
const isJoker = (id) => parseTile(id).joker;
export const sameSets = (a, b) =>
  a.length === b.length && a.every((s, i) => s.id === b[i].id && s.tiles.join() === b[i].tiles.join());

export function isMyTurn(state) {
  return state?.phase === 'playing' && state.turn?.playerId === state.you;
}

/** Begins a turn from a server state. A draft already on the server (after a reload) is picked up again. */
export function startTurn(state) {
  const board = state.board;
  const picksUp = state.draft && !sameSets(state.draft, board);
  return {
    n: state.turn.n,
    round: state.round,
    board,
    rack: state.rack,
    opened: Boolean(state.players.find((p) => p.id === state.you)?.opened),
    sets: picksUp ? state.draft : board,
    past: picksUp ? [board] : [],
  };
}

/**
 * Decides what the local draft becomes when a state arrives. The local one wins during the turn;
 * after a reconnect the server's wins, unless moves were made while the line was down (`unsent`).
 */
export function syncTurn(turn, state, { reconnected = false, unsent = false } = {}) {
  if (!isMyTurn(state)) return null;
  if (!turn || turn.n !== state.turn.n || turn.round !== state.round) return startTurn(state);
  if (!reconnected || unsent || sameSets(turn.sets, state.draft ?? state.board)) return turn;
  return startTurn(state);
}

export function playedTiles(turn) {
  const onTable = new Set(tilesOf(turn.sets).flat());
  return turn.rack.filter((id) => onTable.has(id));
}

/** Before the first move only the player's own tiles may be touched. */
export function mayMove(turn, tile) {
  return turn.opened || turn.rack.includes(tile);
}

export function mayJoin(turn, setId) {
  if (turn.opened) return true;
  const set = turn.sets.find((s) => s.id === setId);
  return Boolean(set) && set.tiles.every((id) => turn.rack.includes(id));
}

/** Jokers have to wait until the first move is made. */
export function mayLay(turn, tiles) {
  return turn.opened || !tiles.some(isJoker);
}

export function mayReturn(turn, tiles) {
  return tiles.every((id) => turn.rack.includes(id));
}

/** Adds tiles to a set at `index`, tidying and splitting where that makes everything valid. */
export function placeTiles(ids, tiles, index = ids.length) {
  if (tiles.length === 1) return placeTile(ids, tiles[0], index);
  const raw = [...ids.slice(0, index), ...tiles, ...ids.slice(index)];
  const tidy = normalizeSet(raw);
  if (tidy) return [tidy];

  let sets = [ids];
  for (const tile of tiles) {
    const at = sets.findIndex((s) => placeTile(s, tile).every(analyzeSet));
    if (at < 0) return asTwoSets(ids, tiles) ?? [raw];
    sets = [...sets.slice(0, at), ...placeTile(sets[at], tile), ...sets.slice(at + 1)];
  }
  return sets;
}

/** One straight cut through `ids`, with each new tile on the side where it fits, or null. */
function asTwoSets(ids, tiles) {
  if (tiles.length > 4) return null; // that many make sets of their own
  for (let cut = 1; cut < ids.length; cut++) {
    for (let sides = 0; sides < 2 ** tiles.length; sides++) {
      const left = normalizeSet([...ids.slice(0, cut), ...tiles.filter((_, i) => sides & (1 << i))]);
      const right = left && normalizeSet([...tiles.filter((_, i) => !(sides & (1 << i))), ...ids.slice(cut)]);
      if (right) return [left, right];
    }
  }
  return null;
}

const isTableJoker = (turn, id) => isJoker(id) && turn.board.some((s) => s.tiles.includes(id));

/**
 * Like placeTiles, but if the set has no room left for a joker from the table, that joker steps out of it. It waits beside
 * the set, as a set of its own, until it is taken somewhere else. Returns { sets, freed }.
 */
function placeAndFree(turn, ids, tiles, index = ids.length) {
  const sets = placeTiles(ids, tiles, index);
  if (sets.every(analyzeSet) || tiles.every(isJoker)) return { sets, freed: [] }; // one joker never takes the place of another

  let choices = [[]]; // which jokers step out: one, or more
  for (const joker of ids.filter((id) => isTableJoker(turn, id))) choices = [...choices, ...choices.map((some) => [...some, joker])];
  for (const freed of choices.slice(1).sort((a, b) => a.length - b.length)) {
    const smaller = placeTiles(ids.filter((id) => !freed.includes(id)), tiles);
    if (smaller.every(analyzeSet)) return { sets: smaller, freed };
  }
  return { sets, freed: [] };
}

/** Whether tiles may be dropped on a set and leave it finished. Other sets may be unfinished. */
export function welcomes(turn, set, tiles) {
  return mayJoin(turn, set.id) && mayLay(turn, tiles) && placeAndFree(turn, set.tiles, tiles).sets.every(analyzeSet);
}

/** Where the first of `tiles` would end up among `ids`, the rest of the set, if dropped at `index`. For the preview slot. */
export function landingIndex(turn, ids, tiles, index) {
  const placed = placeAndFree(turn, ids, tiles, index).sets.flat();
  const first = placed.findIndex((id) => !ids.includes(id));
  return first === 0 ? 0 : ids.indexOf(placed[first - 1]) + 1;
}

/**
 * Takes tiles out of a set. A run cut in the middle becomes two runs if both halves can stand alone. If they can't, a joker
 * of the set may fill the hole.
 */
function without(tiles, gone) {
  const pieces = [[]];
  for (const id of tiles) {
    if (gone.has(id)) pieces.push([]);
    else pieces[pieces.length - 1].push(id);
  }
  const halves = pieces.filter((p) => p.length > 0);
  if (halves.length === 0 || halves.every(analyzeSet)) return halves;
  const rest = halves.flat();
  return [normalizeSet(rest) ?? rest];
}

function freshId(turn, taken) {
  for (let i = 1; ; i++) {
    const id = `t${turn.n}-${i}`;
    if (!taken.has(id)) {
      taken.add(id);
      return id;
    }
  }
}

function commit(turn, sets) {
  const seen = (list) => tilesOf(list).join('|'); // a set that only got another id is no step to undo
  return seen(turn.sets) === seen(sets) ? turn : { ...turn, sets, past: [...turn.past, turn.sets] };
}

/**
 * Moves tiles from wherever they are. `to` is one of
 *   { kind: 'set', id, index }  index counts the tiles that stay, i.e. without the ones being moved
 *   { kind: 'new' }             a new set at the end of the table
 *   { kind: 'rack' }            back to the rack, only for tiles that came from it this turn
 * An illegal move returns the same turn.
 */
export function moveTiles(turn, tiles, to) {
  if (tiles.length === 0 || !tiles.every((id) => mayMove(turn, id))) return turn;
  if (to.kind === 'rack' ? !mayReturn(turn, tiles) : !mayLay(turn, tiles)) return turn;
  const target = to.kind === 'set' ? turn.sets.find((s) => s.id === to.id) : null;
  if (to.kind === 'set' && (!target || !mayJoin(turn, to.id))) return turn;

  const gone = new Set(tiles);
  const taken = new Set([...turn.sets, ...turn.board].map((s) => s.id));
  const sets = [];
  const add = (id, pieces) => pieces.forEach((p, i) => sets.push({ id: i === 0 ? id : freshId(turn, taken), tiles: p }));
  const place = (rest) => {
    const { sets: placed, freed } = placeAndFree(turn, rest, tiles, to.index);
    return [...placed, ...freed.map((joker) => [joker])];
  };
  for (const set of turn.sets) {
    if (set === target) add(set.id, place(set.tiles.filter((id) => !gone.has(id))));
    else if (set.tiles.some((id) => gone.has(id))) add(set.id, without(set.tiles, gone));
    else sets.push(set);
  }
  if (to.kind === 'new') add(freshId(turn, taken), place([]));
  if (to.kind !== 'rack') return commit(turn, sets);

  // Taking back just what the last move laid down also mends what that move cut.
  const before = turn.past[turn.past.length - 1];
  const held = (list) => tilesOf(list).flat().sort().join();
  return commit(turn, before && held(before) === held(sets) ? before : sets);
}

/** Lays every finished set that sits side by side on the rack, as one step. Before the first move those without jokers. */
export function layReady(turn, order) {
  const played = new Set(playedTiles(turn));
  const inHand = order.filter((id) => turn.rack.includes(id) && !played.has(id));
  return laySets(turn, readySets(inHand, { jokers: turn.opened }).map((r) => inHand.slice(r.start, r.end)));
}

export function laySets(turn, groups) {
  const taken = new Set([...turn.sets, ...turn.board].map((s) => s.id));
  return commit(turn, [...turn.sets, ...groups.map((tiles) => ({ id: freshId(turn, taken), tiles }))]);
}

export function undo(turn) {
  if (turn.past.length === 0) return turn;
  return { ...turn, sets: turn.past[turn.past.length - 1], past: turn.past.slice(0, -1) };
}

/** Everything back to how the turn began. Undo brings the work back. */
export function putBack(turn) {
  return commit(turn, turn.board);
}

/**
 * { canEnd, reason, played, points, changed, unfinished: [set ids], freeJokers: [set ids] }
 * freeJokers  the sets that are nothing but jokers from the table, which have to go somewhere before the turn can end
 */
export function turnStatus(turn) {
  const before = tilesOf(turn.board);
  const after = tilesOf(turn.sets);
  const verdict = validateTurn({ before, after, rack: turn.rack, opened: turn.opened });
  return {
    canEnd: verdict.ok,
    reason: verdict.ok ? null : verdict.reason,
    played: playedTiles(turn).length,
    points: verdict.points,
    changed: !sameSets(turn.board, turn.sets),
    unfinished: turn.sets.filter((s) => !analyzeSet(s.tiles)).map((s) => s.id),
    freeJokers: turn.sets.filter((s) => s.tiles.every((id) => isTableJoker(turn, id))).map((s) => s.id),
  };
}

/** What the one big button does right now. */
export function mainAction(turn, poolCount) {
  const status = turnStatus(turn);
  if (status.played > 0) return { does: 'end', enabled: status.canEnd };
  return { does: poolCount > 0 ? 'draw' : 'pass', enabled: true };
}

/** What sits ready on a rack, and whether it could be laid down as things stand. */
export function readyPlan(rack, opened) {
  const groups = readySets(rack, { jokers: opened });
  const points = groups.reduce((sum, g) => sum + g.points, 0);
  return { groups, points, playable: groups.length > 0 && (opened || points >= FIRST_MOVE_POINTS) };
}

/** The words under a set during my turn, or null if it is fine. */
export function noteOn(status, set) {
  if (status.freeJokers.includes(set.id)) return text.note.freeJoker;
  return unfinishedNote(set.tiles);
}

/** A short note for a set that isn't finished, e.g. "Needs a third 7". Null if the set is fine. */
export function unfinishedNote(ids) {
  if (analyzeSet(ids)) return null;
  const plain = ids.map(parseTile).filter((t) => !t.joker);
  if (ids.length === 1) return text.note.twoMore;
  if (plain.length === 0) return text.note.number;

  const sameNumber = plain.every((t) => t.num === plain[0].num);
  const colors = new Set(plain.map((t) => t.color));
  if (sameNumber && plain.length > 1) {
    const twin = plain.find((t, i) => plain.findIndex((o) => o.color === t.color) !== i);
    if (twin) return text.note.twice(twin);
    return ids.length === 2 ? text.note.third(plain[0].num) : text.note.tooMany;
  }
  if (ids.length === 2 && plain.length === 1) return text.note.oneMore;
  if (colors.size > 1) return text.note.noSet;

  const nums = plain.map((t) => t.num).sort((a, b) => a - b);
  const holes = [];
  for (let n = nums[0] + 1; n < nums[nums.length - 1]; n++) if (!nums.includes(n)) holes.push(n);
  const jokers = ids.length - plain.length;
  const repeats = new Set(nums).size !== nums.length;
  if (!repeats && holes.length - jokers === 1 && jokers === 0) return text.note.missing({ ...plain[0], num: holes[0] });
  if (!repeats && holes.length <= jokers && ids.length === 2) return text.note.oneMore;
  const oneGap = holes.length > jokers && holes.every((n, i) => n === holes[0] + i);
  if (!repeats && oneGap && nums[0] === 1 && nums[nums.length - 1] === 13) return text.note.after13;
  return text.note.noSet;
}
