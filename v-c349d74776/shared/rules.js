// Rumi rules engine. Pure functions, no I/O. The server and the browser both import this file.
//
// A tile is a string id: colour letter + number + "-" + copy, e.g. "r7-0". Jokers are "J-0".."J-3".
// A set on the table is an array of tile ids, in the order they are shown.

export const COLORS = ['r', 'b', 'k', 'o']; // red, blue, black, orange
export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 6;
export const RACK_SIZE = 14;
export const FIRST_MOVE_POINTS = 30;
export const JOKER_PENALTY = 30;
export const PENALTY_DRAW = 3;

/** Every tile for a table of this size: 106 for 2-4 players, 160 for 5-6. */
export function buildDeck(playerCount) {
  const big = playerCount > 4;
  const copies = big ? 3 : 2;
  const jokers = big ? 4 : 2;
  const deck = [];
  for (let copy = 0; copy < copies; copy++) {
    for (const color of COLORS) for (let num = 1; num <= 13; num++) deck.push(`${color}${num}-${copy}`);
  }
  for (let copy = 0; copy < jokers; copy++) deck.push(`J-${copy}`);
  return deck;
}

export function parseTile(id) {
  if (id[0] === 'J') return { id, joker: true, color: null, num: null };
  return { id, joker: false, color: id[0], num: Number(id.slice(1, id.indexOf('-'))) };
}

/**
 * Reads a set in exactly the order given. Returns null if it is not a valid set, otherwise
 * { kind: 'run' | 'group', values, points }. `values` is the number each tile stands for, jokers included.
 * A set needs at least one numbered tile. If it reads as both kinds (one number, two jokers), the
 * reading worth more points wins; the tiles stay flexible either way.
 */
export function analyzeSet(ids) {
  const readings = readSet(ids);
  if (readings.length === 0) return null;
  const { kind, values, points } = readings.reduce((best, r) => (r.points > best.points ? r : best));
  return { kind, values, points };
}

/** Every way a set can be read: as a run, as a group, both or neither. */
function readSet(ids) {
  const size = ids.length;
  const readings = [];
  if (size < 3 || size > 13) return readings;
  const tiles = ids.map(parseTile);
  const plain = tiles.filter((t) => !t.joker);
  if (plain.length === 0) return readings;

  const num = plain[0].num;
  if (size <= 4 && plain.every((t) => t.num === num) && new Set(plain.map((t) => t.color)).size === plain.length) {
    readings.push({ kind: 'group', values: tiles.map(() => num), points: num * size });
  }

  if (plain.every((t) => t.color === plain[0].color)) {
    const at = tiles.findIndex((t) => !t.joker);
    const start = tiles[at].num - at;
    const inOrder = tiles.every((t, i) => t.joker || t.num === start + i);
    if (inOrder && start >= 1 && start + size - 1 <= 13) {
      const values = tiles.map((_, i) => start + i);
      readings.push({ kind: 'run', values, points: values.reduce((a, b) => a + b, 0) });
    }
  }
  return readings;
}

/**
 * Returns the tiles in an order that makes a valid set, or null if no order does.
 * An order that is already valid is kept, so a joker stays where the player put it.
 */
export function normalizeSet(ids) {
  if (analyzeSet(ids)) return ids.slice();
  const tiles = ids.map(parseTile);
  const jokers = tiles.filter((t) => t.joker).map((t) => t.id);
  const plain = tiles.filter((t) => !t.joker).sort((a, b) => a.num - b.num);
  if (plain.length === 0 || plain.some((t) => t.color !== plain[0].color)) return null;

  const out = [plain[0].id];
  for (let i = 1; i < plain.length; i++) {
    const gap = plain[i].num - plain[i - 1].num - 1;
    if (gap < 0 || gap > jokers.length) return null; // repeated number, or too few jokers to bridge it
    for (let g = 0; g < gap; g++) out.push(jokers.shift());
    out.push(plain[i].id);
  }
  let high = plain[plain.length - 1].num;
  while (jokers.length) {
    if (high < 13) { out.push(jokers.shift()); high++; } else out.unshift(jokers.shift());
  }
  return analyzeSet(out) ? out : null;
}

/**
 * Splits a run in two around a tile whose number it already holds:
 * 6-7-8-9-10 plus another 8 becomes 6-7-8 and 8-9-10. Returns [left, right] or null.
 */
export function splitRun(ids, tileId) {
  const tile = parseTile(tileId);
  const set = analyzeSet(ids);
  if (tile.joker || !set || set.kind !== 'run') return null;
  const at = set.values.indexOf(tile.num);
  if (at < 0) return null;
  // The new tile can end the left half or begin the right one. With jokers about, sometimes only one works.
  const cuts = [
    [[...ids.slice(0, at), tileId], ids.slice(at)],
    [ids.slice(0, at + 1), [tileId, ...ids.slice(at + 1)]],
  ];
  return cuts.find((halves) => halves.every((half) => analyzeSet(half))) ?? null;
}

/**
 * Puts a tile into a set at `index` and tidies the result. Returns an array of one or two sets.
 * If nothing valid comes out, the tile simply sits where it was dropped and the set is unfinished.
 */
export function placeTile(ids, tileId, index = ids.length) {
  const raw = [...ids.slice(0, index), tileId, ...ids.slice(index)];
  const tidy = normalizeSet(raw);
  if (tidy) return [tidy];
  return splitRun(ids, tileId) ?? [raw];
}

/**
 * Checks that `after` is made of exactly the tiles that were on the table plus tiles from this rack.
 * It says nothing about whether the sets are valid. Returns { ok, reason?, played }.
 */
export function checkTiles({ before, after, rack }) {
  const table = new Set(before.flat());
  const mine = new Set(rack);
  const seen = new Set();
  const played = [];
  for (const id of after.flat()) {
    if (seen.has(id)) return { ok: false, reason: 'DUPLICATE_TILE', played: [] };
    seen.add(id);
    if (table.has(id)) continue;
    if (!mine.has(id)) return { ok: false, reason: 'NOT_YOUR_TILE', played: [] };
    played.push(id);
  }
  for (const id of table) if (!seen.has(id)) return { ok: false, reason: 'TILE_LEFT_TABLE', played: [] };
  return { ok: true, played };
}

const isJoker = (id) => id[0] === 'J';

/** Every way to take `n` items from a list. */
function choose(items, n) {
  if (n === 0) return [[]];
  return items.flatMap((item, i) => choose(items.slice(i + 1), n - 1).map((rest) => [item, ...rest]));
}

/**
 * The tiles the jokers of a set may stand for, taken together: [["b5", "k5"], ["b5", "o5"], ...].
 * Together, because the jokers of a group are different colours: they can't both be the blue 5.
 */
function jokerFaces(ids) {
  const plain = ids.filter((id) => !isJoker(id)).map(parseTile);
  const jokers = ids.length - plain.length;
  if (jokers === 0) return [[]];
  return readSet(ids).flatMap(({ kind, values }) => {
    const { color, num } = plain[0];
    if (kind === 'run') return [values.filter((_, i) => isJoker(ids[i])).map((value) => color + value)];
    const missing = COLORS.filter((other) => !plain.some((t) => t.color === other));
    return choose(missing.map((other) => other + num), jokers);
  });
}

/** The same for a whole table: every reading lists all its jokers as { set, face }. */
function readJokers(sets) {
  return sets.reduce((readings, ids, set) => {
    const here = jokerFaces(ids).map((faces) => faces.map((face) => ({ set, face })));
    return readings.flatMap((reading) => here.map((jokers) => [...reading, ...jokers]));
  }, [[]]);
}

/** The fewest of `jokers` that are none of the ones that `were` there. `same` says whether two may be one joker. */
function strangersAmong(jokers, were, same) {
  if (jokers.length === 0) return [];
  const [joker, ...others] = jokers;
  const matches = were.filter((one) => same(one, joker));
  if (matches.length === 0) return [joker, ...strangersAmong(others, were, same)];
  return matches.map((match) => strangersAmong(others, were.filter((one) => one !== match), same))
    .reduce((a, b) => (b.length < a.length ? b : a));
}

/**
 * The joker rule. A joker on the table stands for one exact tile. It has been freed once it stands for anything
 * else, or has none of the tiles it lay with beside it. A freed joker has to go into a new set, not onto one that
 * was already there.
 * Returns the index in `after` of a set that breaks this, or -1. Both boards must hold only valid sets.
 * Jokers look alike, so it only matters whether the finished table can be explained, not which joker went where.
 */
export function misplacedJoker({ before, after }) {
  if (!before.flat().some(isJoker)) return -1;
  // A set is old if one that was on the table is still in it, with or without the jokers it had.
  const isOld = after.map((ids) => before.some((old) => old.length > 0 && old.every((id) => isJoker(id) || ids.includes(id))));
  const neverFreed = (was, now) => was.face === now.face && before[was.set].some((id) => !isJoker(id) && after[now.set].includes(id));

  let wrong = [];
  for (const were of readJokers(before)) {
    for (const now of readJokers(after)) {
      // The jokers in old sets that did not stay as they were. Each must have come from the rack.
      const strangers = strangersAmong(now.filter(({ set }) => isOld[set]), were, neverFreed);
      if (strangers.length <= now.length - were.length) return -1;
      if (wrong.length === 0 || strangers.length < wrong.length) wrong = strangers;
    }
  }
  return wrong[0]?.set ?? -1;
}

/** Sets with the same key hold the same tiles and read the same, so no joker in them has changed. */
const setKey = (ids) => [ids.slice().sort(), ...readSet(ids).map((reading) => reading.values)].join(' ');

/**
 * Decides whether a finished turn is legal.
 * before / after: arrays of sets, empty ones ignored. rack: the player's tiles when the turn began. opened: has made a first move.
 * Returns { ok: true, played, points } or { ok: false, reason, played, points }.
 */
export function validateTurn({ before, after, rack, opened }) {
  const sets = after.filter((s) => s.length > 0);
  const tiles = checkTiles({ before, after: sets, rack });
  if (!tiles.ok) return { ok: false, reason: tiles.reason, played: [], points: 0 };
  const { played } = tiles;
  const fail = (reason, points = 0) => ({ ok: false, reason, played, points });
  if (played.length === 0) return fail('NO_TILES_PLAYED');

  const mine = new Set(played);
  let points = 0;
  if (!opened) {
    const untouched = new Set(sets.map(setKey));
    if (!before.every((s) => s.length === 0 || untouched.has(setKey(s)))) return fail('FIRST_MOVE_TOUCHED_TABLE');
    points = sets.filter((s) => s.every((id) => mine.has(id))).reduce((sum, s) => sum + (analyzeSet(s)?.points ?? 0), 0);
  }
  if (sets.some((s) => !analyzeSet(s))) return fail('BAD_SET', points);
  if (!opened && points < FIRST_MOVE_POINTS) return fail('FIRST_MOVE_TOO_LOW', points);
  if (misplacedJoker({ before, after: sets }) >= 0) return fail('JOKER_NEEDS_NEW_SET', points);
  return { ok: true, played, points };
}

/** What the tiles left on a rack cost at the end of a round. */
export function rackValue(ids) {
  return ids.reduce((sum, id) => sum + (id[0] === 'J' ? JOKER_PENALTY : parseTile(id).num), 0);
}

/**
 * Scores a round. racks: { playerId: tileIds }. order: player ids in turn order.
 * If someone is out of tiles they win and gain what everyone else loses. If the round is stuck, the
 * lowest rack wins and the others lose the difference. Ties go to fewer tiles, then to turn order.
 */
export function scoreRound({ racks, order }) {
  const value = (id) => rackValue(racks[id]);
  const ranked = order.slice().sort((a, b) => value(a) - value(b) || racks[a].length - racks[b].length);
  const winnerId = order.find((id) => racks[id].length === 0) ?? ranked[0];
  const floor = value(winnerId);
  const deltas = {};
  let won = 0;
  for (const id of order) {
    if (id === winnerId) continue;
    const lost = value(id) - floor;
    deltas[id] = -lost || 0;
    won += lost;
  }
  deltas[winnerId] = won;
  return { winnerId, deltas };
}

/**
 * Finds sets that sit side by side on a rack, so the player can see what is ready to play: the split of the row that
 * is worth most, the longer sets first where that makes no difference. Returns [{ start, end, points }], `end` exclusive.
 */
export function readySets(rack) {
  const best = Array.from({ length: rack.length + 1 }, () => ({ total: 0, sets: [] })); // best[i]: for the tiles from i on
  for (let start = rack.length - 3; start >= 0; start--) {
    best[start] = best[start + 1];
    for (let end = start + 3; end <= Math.min(rack.length, start + 13); end++) {
      const set = analyzeSet(rack.slice(start, end));
      if (!set || set.points + best[end].total < best[start].total) continue;
      best[start] = { total: set.points + best[end].total, sets: [{ start, end, points: set.points }, ...best[end].sets] };
    }
  }
  return best[0].sets;
}

const colorRank = (t) => (t.joker ? 9 : COLORS.indexOf(t.color));
const numRank = (t) => (t.joker ? 99 : t.num);

export function sortByColor(ids) {
  return ids.map(parseTile).sort((a, b) => colorRank(a) - colorRank(b) || numRank(a) - numRank(b) || (a.id < b.id ? -1 : 1)).map((t) => t.id);
}

export function sortByNumber(ids) {
  return ids.map(parseTile).sort((a, b) => numRank(a) - numRank(b) || colorRank(a) - colorRank(b) || (a.id < b.id ? -1 : 1)).map((t) => t.id);
}
