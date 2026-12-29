// The player's own work in progress during their turn. Pure functions: every change returns a new turn.
//
// A turn is { n, round, board, rack, opened, sets, past }.
//   board  the table when the turn began, [{ id, tiles }]
//   rack   the player's tiles when the turn began (tiles already laid down are still listed here)
//   sets   the table as the player has it now
//   past   earlier versions of `sets`, for undo

import {
  COLORS, FIRST_MOVE_POINTS, analyzeSet, misplacedJoker, normalizeSet, parseTile, placeTile, readySets, validateTurn,
} from '../shared/rules.js';

const tilesOf = (sets) => sets.map((s) => s.tiles);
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
    if (at < 0) return [raw];
    sets = [...sets.slice(0, at), ...placeTile(sets[at], tile), ...sets.slice(at + 1)];
  }
  return sets;
}

// ---- jokers ----
// A joker on the table stands for one exact tile. When a drop takes its place away, it steps out of the set and
// waits beside it as a set of its own, ready for the new set it has to go into.

const EVERY_TILE = COLORS.flatMap((color) => Array.from({ length: 13 }, (_, i) => `${color}${i + 1}-any`));

const withTile = (ids, joker, tile) => ids.map((id) => (id === joker ? tile : id));

/** The tiles a joker may stand for in a set. */
const standsFor = (ids, joker) => EVERY_TILE.filter((tile) => analyzeSet(withTile(ids, joker, tile)));

const homeOf = (turn, id) => turn.board.find((s) => s.tiles.includes(id));
const isTableJoker = (turn, id) => parseTile(id).joker && homeOf(turn, id) !== undefined;

/** A set made this turn: no set from the start of the turn lies in it whole. Same test as in the rules. */
function isNewSet(turn, ids) {
  return !turn.board.some((old) => old.tiles.every((id) => parseTile(id).joker || ids.includes(id)));
}

/** Whether a table joker is still the same tile, beside one it lay with. */
function isUnchanged(turn, joker, ids) {
  const home = homeOf(turn, joker).tiles;
  if (!home.some((id) => !parseTile(id).joker && ids.includes(id))) return false;
  return standsFor(home, joker).some((tile) => analyzeSet(withTile(ids, joker, tile)));
}

/** Whether a table joker is right in this set: unchanged, or in a new set. */
const sitsRight = (turn, joker, ids) => isNewSet(turn, ids) || isUnchanged(turn, joker, ids);

/** Whether this is a finished set in which every table joker passes `test`. */
const isRight = (turn, ids, test = sitsRight) =>
  analyzeSet(ids) !== null && ids.every((id) => !isTableJoker(turn, id) || test(turn, id, ids));

function tableIsRight(turn, sets) {
  return sets.every((ids) => analyzeSet(ids)) && misplacedJoker({ before: tilesOf(turn.board), after: sets }) < 0;
}

/** These tiles in an order that isRight, or null. An order that already is one is kept. */
function asOneSet(turn, ids, test = sitsRight) {
  if (isRight(turn, ids, test)) return ids;
  if (!normalizeSet(ids)) return null; // no order makes a set of them
  let rows = [ids.filter((id) => !parseTile(id).joker).sort((a, b) => parseTile(a).num - parseTile(b).num)];
  for (const joker of ids.filter((id) => parseTile(id).joker)) {
    const places = Array.from({ length: rows[0].length + 1 }, (_, i) => rows[0].length - i); // the high end first
    rows = rows.flatMap((row) => places.map((at) => [...row.slice(0, at), joker, ...row.slice(at)]));
  }
  return rows.find((row) => isRight(turn, row, test)) ?? null;
}

/** The same as two sets: one straight cut through `ids`, each new tile on the side where it fits. No joker changes. */
function asTwoSets(turn, ids, tiles) {
  if (tiles.length > 4) return null; // that many make sets of their own
  for (let cut = 1; cut < ids.length; cut++) {
    for (let sides = 0; sides < 2 ** tiles.length; sides++) {
      const left = asOneSet(turn, [...ids.slice(0, cut), ...tiles.filter((_, i) => sides & (1 << i))], isUnchanged);
      const right = left && asOneSet(turn, [...tiles.filter((_, i) => !(sides & (1 << i))), ...ids.slice(cut)], isUnchanged);
      if (right) return [left, right];
    }
  }
  return null;
}

/**
 * Like placeTiles, but tries harder, and minds the jokers from the table: they keep standing for their tile if they
 * can, and step out if that tile takes their place. Returns { sets, freed }.
 */
function placeAndFree(turn, ids, tiles, index = ids.length) {
  const allRight = (sets) => sets.every((set) => isRight(turn, set));
  const sets = placeTiles(ids, tiles, index);
  if (allRight(sets)) return { sets, freed: [] };

  let choices = [[]]; // which jokers step out: none, one, or more
  for (const joker of ids.filter((id) => isTableJoker(turn, id))) choices = [...choices, ...choices.map((some) => [...some, joker])];
  choices.sort((a, b) => a.length - b.length);
  const laid = [...ids.slice(0, index), ...tiles, ...ids.slice(index)];
  const less = (list, freed) => list.filter((id) => !freed.includes(id));
  for (const freed of choices) {
    const one = asOneSet(turn, less(laid, freed));
    if (one) return { sets: [one], freed };
  }
  for (const freed of choices) {
    const rest = less(ids, freed);
    const several = asTwoSets(turn, rest, tiles) ?? placeTiles(rest, tiles);
    if (allRight(several)) return { sets: several, freed };
  }
  // A joker that may not stay on this set is marked. Anything else is left as it was dropped, unfinished.
  return { sets: tiles.some((id) => isTableJoker(turn, id)) ? sets : [laid], freed: [] };
}

/** Whether tiles may be dropped on a set and leave it finished, with every joker where it is allowed. Other sets may be unfinished. */
export function welcomes(turn, set, tiles) {
  if (!mayJoin(turn, set.id)) return false;
  const { sets } = placeAndFree(turn, set.tiles, tiles);
  if (sets.every((ids) => isRight(turn, ids))) return true;
  return sets.every(analyzeSet) && misplacedIn(moveTiles(turn, tiles, { kind: 'set', id: set.id })) === null;
}

/** Where the first of `tiles` would end up among `ids`, the rest of the set, if dropped at `index`. For the preview slot. */
export function landingIndex(turn, ids, tiles, index) {
  const placed = placeAndFree(turn, ids, tiles, index).sets.flat();
  const first = placed.findIndex((id) => !ids.includes(id));
  return first === 0 ? 0 : ids.indexOf(placed[first - 1]) + 1;
}

/** Takes tiles out of a set. A run cut in the middle becomes two runs if both halves can stand alone. */
function without(turn, tiles, gone) {
  const rest = tiles.filter((id) => !gone.has(id));
  if (rest.length === 0) return [];
  // Jokers look alike, so one that stays may also fill the place of one that goes.
  const looksRight = (_, joker, row) => tiles.some((one) => isTableJoker(turn, one) && isUnchanged(turn, one, withTile(row, joker, one)));
  const tidy = asOneSet(turn, rest) ?? asOneSet(turn, rest, looksRight);
  if (tidy) return [tidy];
  const pieces = [[]];
  for (const id of tiles) {
    if (gone.has(id)) pieces.push([]);
    else pieces[pieces.length - 1].push(id);
  }
  const halves = pieces.filter((p) => p.length > 0);
  return halves.length > 1 && halves.every(analyzeSet) ? halves : [rest];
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
  if (to.kind === 'rack' && !mayReturn(turn, tiles)) return turn;
  const target = to.kind === 'set' ? turn.sets.find((s) => s.id === to.id) : null;
  if (to.kind === 'set' && (!target || !mayJoin(turn, to.id))) return turn;

  const gone = new Set(tiles);
  /** The whole table after the move, with `place` deciding what the target or new set becomes. */
  function tableWith(place) {
    const taken = new Set([...turn.sets, ...turn.board].map((s) => s.id));
    const sets = [];
    const add = (id, pieces) => pieces.forEach((p, i) => sets.push({ id: i === 0 ? id : freshId(turn, taken), tiles: p }));
    for (const set of turn.sets) {
      if (set === target) add(set.id, place(set.tiles.filter((id) => !gone.has(id))));
      else if (set.tiles.some((id) => gone.has(id))) add(set.id, without(turn, set.tiles, gone));
      else sets.push(set);
    }
    if (to.kind === 'new') add(freshId(turn, taken), place([]));
    return sets;
  }

  const plain = tableWith((rest) => placeTiles(rest, tiles, to.index));
  if (to.kind === 'rack') {
    // Taking back just what the last move laid down also mends what that move cut.
    const before = turn.past[turn.past.length - 1];
    const held = (sets) => tilesOf(sets).flat().sort().join();
    return commit(turn, before && held(before) === held(plain) ? before : plain);
  }
  if (tableIsRight(turn, tilesOf(plain))) return commit(turn, plain);
  return commit(turn, tableWith((rest) => {
    const { sets, freed } = placeAndFree(turn, rest, tiles, to.index);
    return [...sets, ...freed.map((joker) => [joker])];
  }));
}

/** Lays every finished set that sits side by side on the rack, as one step. */
export function layReady(turn, order) {
  const played = new Set(playedTiles(turn));
  const inHand = order.filter((id) => turn.rack.includes(id) && !played.has(id));
  return laySets(turn, readySets(inHand).map((r) => inHand.slice(r.start, r.end)));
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
 * { canEnd, reason, played, points, changed, unfinished: [set ids], misplaced, freeJokers: [set ids], freeJoker }
 * misplaced   the set holding a freed joker that may not stay there, or null
 * freeJokers  the sets that are nothing but a joker from the table, waiting for a new set. freeJoker is the first, or null
 */
export function turnStatus(turn) {
  const before = tilesOf(turn.board);
  const after = tilesOf(turn.sets);
  const verdict = validateTurn({ before, after, rack: turn.rack, opened: turn.opened });
  const freeJokers = turn.sets.filter((s) => s.tiles.every((id) => isTableJoker(turn, id))).map((s) => s.id);
  return {
    canEnd: verdict.ok,
    reason: verdict.ok ? null : verdict.reason,
    played: playedTiles(turn).length,
    points: verdict.points,
    changed: !sameSets(turn.board, turn.sets),
    unfinished: turn.sets.filter((s) => !analyzeSet(s.tiles)).map((s) => s.id),
    misplaced: turn.opened ? misplacedIn(turn) : null,
    freeJokers,
    freeJoker: freeJokers[0] ?? null,
  };
}

function misplacedIn(turn) {
  // The rules only judge a finished table, so every joker in an unfinished set is taken to get a new set of its own.
  const whole = turn.sets.filter((s) => analyzeSet(s.tiles));
  const waiting = turn.sets.filter((s) => !analyzeSet(s.tiles)).flatMap((s) => s.tiles.filter((id) => parseTile(id).joker));
  const after = [...tilesOf(whole), ...waiting.map((joker) => [joker, 'r13-any', 'b13-any', 'k13-any'])];
  return whole[misplacedJoker({ before: tilesOf(turn.board), after })]?.id ?? null;
}

/** What the one big button does right now. */
export function mainAction(turn, poolCount) {
  const status = turnStatus(turn);
  if (status.played > 0) return { does: 'end', enabled: status.canEnd };
  return { does: poolCount > 0 ? 'draw' : 'pass', enabled: true };
}

/** What sits ready on a rack, and whether it could be laid down as things stand. */
export function readyPlan(rack, opened) {
  const groups = readySets(rack);
  const points = groups.reduce((sum, g) => sum + g.points, 0);
  return { groups, points, playable: groups.length > 0 && (opened || points >= FIRST_MOVE_POINTS) };
}

const COLOR = { r: 'red', b: 'blue', k: 'black', o: 'orange' };

/** The words under a set during my turn, or null if it is fine. */
export function noteOn(status, set) {
  if (set.id === status.misplaced) return 'Joker must move';
  if (status.freeJokers.includes(set.id)) return 'Needs a new set';
  return unfinishedNote(set.tiles);
}

/** A short note for a set that isn't finished, e.g. "Needs a third 7". Null if the set is fine. */
export function unfinishedNote(ids) {
  if (analyzeSet(ids)) return null;
  const plain = ids.map(parseTile).filter((t) => !t.joker);
  if (ids.length === 1) return 'Needs 2 more';
  if (plain.length === 0) return 'Needs a number';

  const sameNumber = plain.every((t) => t.num === plain[0].num);
  const colors = new Set(plain.map((t) => t.color));
  if (sameNumber && plain.length > 1) {
    const twin = plain.find((t, i) => plain.findIndex((o) => o.color === t.color) !== i);
    if (twin) return `Two ${COLOR[twin.color]} ${twin.num}s`;
    return ids.length === 2 ? `Needs a third ${plain[0].num}` : 'Too many tiles';
  }
  if (ids.length === 2 && plain.length === 1) return 'Needs one more';
  if (colors.size > 1) return 'Not a set yet';

  const nums = plain.map((t) => t.num).sort((a, b) => a - b);
  const holes = [];
  for (let n = nums[0] + 1; n < nums[nums.length - 1]; n++) if (!nums.includes(n)) holes.push(n);
  const jokers = ids.length - plain.length;
  const repeats = new Set(nums).size !== nums.length;
  if (!repeats && holes.length - jokers === 1 && jokers === 0) return `Needs the ${COLOR[plain[0].color]} ${holes[0]}`;
  if (!repeats && holes.length <= jokers && ids.length === 2) return 'Needs one more';
  const oneGap = holes.length > jokers && holes.every((n, i) => n === holes[0] + i);
  if (!repeats && oneGap && nums[0] === 1 && nums[nums.length - 1] === 13) return '1 can’t follow 13';
  return 'Not a set yet';
}
