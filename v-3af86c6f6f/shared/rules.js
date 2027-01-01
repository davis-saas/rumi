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
  const withTileAt = (at) => [...ids.slice(0, at), tileId, ...ids.slice(at)];
  const raw = withTileAt(index);
  // Another place in the row comes before another order: then no joker has to move.
  const places = [index, ...Array.from({ length: ids.length + 1 }, (_, i) => ids.length - i)];
  const tidy = places.map(withTileAt).find((row) => analyzeSet(row)) ?? normalizeSet(raw);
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

/** Sets with the same key hold the same tiles and read the same: only their order may differ. */
const setKey = (ids) => [ids.slice().sort(), ...readSet(ids).map((reading) => reading.values)].join(' ');

/**
 * Decides whether a finished turn is legal. A first move is made of new sets from the rack alone, without jokers, worth 30
 * points together. After it every tile on the table may go anywhere, jokers too, as long as only whole sets remain.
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
    if (played.some(isJoker)) return fail('FIRST_MOVE_JOKER');
    points = sets.filter((s) => s.every((id) => mine.has(id))).reduce((sum, s) => sum + (analyzeSet(s)?.points ?? 0), 0);
  }
  if (sets.some((s) => !analyzeSet(s))) return fail('BAD_SET', points);
  if (!opened && points < FIRST_MOVE_POINTS) return fail('FIRST_MOVE_TOO_LOW', points);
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
 * is worth most, the longer sets first where that makes no difference. Without `jokers` only sets that have none count, as
 * in a first move. Returns [{ start, end, points }], `end` exclusive.
 */
export function readySets(rack, { jokers = true } = {}) {
  const best = Array.from({ length: rack.length + 1 }, () => ({ total: 0, sets: [] })); // best[i]: for the tiles from i on
  for (let start = rack.length - 3; start >= 0; start--) {
    best[start] = best[start + 1];
    for (let end = start + 3; end <= Math.min(rack.length, start + 13); end++) {
      const row = rack.slice(start, end);
      const set = jokers || !row.some(isJoker) ? analyzeSet(row) : null;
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
