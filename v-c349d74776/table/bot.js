// What a bot would do: the head only. It is given what a player at the table can see, and gives back the table it would
// leave. It keeps no memory and rolls no dice, so the same position always gets the same answer.

import { analyzeSet, misplacedJoker, normalizeSet, sortByColor, validateTurn, COLORS } from '../shared/rules.js';
import { arrange } from './arrange.js';
import { Search, countTiles, isJoker, cellOf } from './search.js';

const TRIES = 6; // how many plans that break the joker rule are looked at
const ENOUGH = 700_000; // ways looked at, about 25 ms on a computer: from here on no new search begins

/**
 * The table a bot would end its turn with, or null if it draws a tile.
 * rack: tile ids. board: the sets on the table when the turn began, as arrays of tile ids. level: 'easy' or 'hard'.
 */
export function choosePlay({ rack, board, opened, level }) {
  const turn = { rack, board, opened };
  return level === 'hard' ? hard(turn) : easy(turn);
}

const verdict = ({ rack, board, opened }, after) => validateTurn({ before: board, after, rack, opened });

/** Lays as many tiles as it can, with the whole table rearranged if that helps. */
function hard(turn) {
  const { rack, board, opened } = turn;
  const search = new Search();
  if (!opened) {
    const counts = countTiles([], rack);
    const plan = findPlan(search, counts, { opening: true });
    return plan && [...board, ...arrange(counts, plan)];
  }

  const counts = countTiles(board, rack);
  const banned = new Set();
  let best = null; // the best table that is allowed, once the best plan of all isn't
  let floor = 0;
  for (let i = 0; i < TRIES && (i === 0 || search.work < ENOUGH); i++) {
    const plan = findPlan(search, counts, { banned, floor });
    if (!plan) break;
    const after = arrange(counts, plan);
    if (verdict(turn, after).ok) return after;
    const mended = mend(turn, after);
    if (mended) return mended;
    if (i === 0) {
      // With every joker left where it is something nearly always stands. From now on only better plans are of interest.
      const still = countTiles(board, rack, true);
      const safe = findPlan(search, still);
      const table = safe && arrange(still, safe);
      if (table && verdict(turn, table).ok) [best, floor] = [table, safe.worth];
    }
    for (const place of misplaced(turn, after)) banned.add(place);
  }
  return best;
}

/** Looks a second time if ways were dropped: those that can't get better than the first plan are out of the way by then. */
function findPlan(search, counts, options = {}) {
  const plan = search.best(counts, options);
  if (!plan || !search.cut || plan.worth === Infinity || search.work > ENOUGH) return plan;
  return search.best(counts, { ...options, floor: plan.worth }) ?? plan;
}

/** Where jokers lie that may not lie there, as places for Search. Those that stayed where they were are not to blame. */
function misplaced({ board }, after) {
  const places = placesOfJokers(after[misplacedJoker({ before: board, after })] ?? []);
  const home = new Set(board.flatMap(placesOfJokers));
  const moved = places.filter((place) => !home.has(place));
  return moved.length > 0 ? moved : places;
}

function placesOfJokers(ids) {
  if (!ids.some(isJoker)) return [];
  const { kind, values } = analyzeSet(ids);
  const color = COLORS.indexOf(ids.find((id) => !isJoker(id))[0]);
  return ids.flatMap((id, i) => (!isJoker(id) ? [] : [kind === 'run' ? cellOf(color, values[i]) : -values[i]]));
}

const withSet = (table, at, ids) => table.map((set, i) => (i === at ? ids : set));
const face = (id) => id.slice(0, id.indexOf('-'));

/**
 * A freed joker may not lie with a whole old set. Often it is enough to cut the new set in two, or to swap one of its
 * tiles with its twin elsewhere on the table. Returns null if it isn't.
 */
function mend(turn, after) {
  const wrong = misplacedJoker({ before: turn.board, after });
  if (wrong < 0) return null;
  const set = after[wrong];
  const tries = [];
  for (let cut = 3; cut <= set.length - 3; cut++) tries.push([...withSet(after, wrong, set.slice(0, cut)), set.slice(cut)]);
  for (const id of set) {
    if (isJoker(id)) continue;
    for (const twin of after.flat()) {
      if (twin === id || face(twin) !== face(id)) continue;
      tries.push(after.map((ids) => ids.map((one) => (one === id ? twin : one === twin ? id : one))));
    }
  }
  return tries.find((sets) => verdict(turn, sets).ok) ?? null;
}

/**
 * Plays like a relaxed friend: lays the sets on its rack, adds tiles to the table where they fit, and now and then takes
 * one tile from a set that can spare it. It overlooks something here and there, but never that it can go out.
 */
function easy(turn) {
  const { rack, board, opened } = turn;
  const notices = attention([...rack, ...board.flat()]);
  const counts = countTiles([], rack);
  const plan = new Search().best(counts, { opening: !opened });
  const own = plan ? arrange(counts, plan) : [];
  if (plan?.worth === Infinity) return [...board, ...own];
  if (!opened) return plan && notices(0.9) ? [...board, ...own] : null;

  let table = [...board, ...own.filter(() => notices(0.9))];
  const hand = () => {
    const laid = new Set(table.flat());
    return rack.filter((id) => !laid.has(id));
  };
  const change = (next) => { if (next && verdict(turn, next).ok) table = next; };
  for (const id of sortByColor(hand())) {
    if (isJoker(id) ? hand().length === 1 : notices(0.8)) change(withTile(table, id));
  }
  if (notices(0.5)) change(withLoan(table, hand()));
  return hand().length < rack.length ? table : null;
}

/** The table with this tile at the end of a set, null if it fits nowhere. */
function withTile(table, id) {
  for (const [i, set] of table.entries()) {
    const longer = [[...set, id], [id, ...set]].find((ids) => analyzeSet(ids));
    if (longer) return withSet(table, i, longer);
  }
  return null;
}

/** The table with a new set of two tiles from the rack and one that another set can spare, null if there is none. */
function withLoan(table, hand) {
  const numbered = hand.filter((id) => !isJoker(id));
  const pairs = numbered.flatMap((id, i) => numbered.slice(i + 1).map((other) => [id, other]));
  for (const [i, set] of table.entries()) {
    if (set.length < 4) continue;
    const spare = analyzeSet(set).kind === 'run' ? [set[0], set[set.length - 1]] : set;
    for (const id of spare) {
      if (isJoker(id)) continue;
      const fresh = pairs.map((pair) => normalizeSet([id, ...pair])).find(Boolean);
      if (fresh) return [...withSet(table, i, set.filter((tile) => tile !== id)), fresh];
    }
  }
  return null;
}

/** Dice that hang on these tiles alone (mulberry32). What is overlooked in one turn is mostly seen in the next. */
function attention(ids) {
  let state = 0;
  for (const letter of ids.join()) state = (Math.imul(state, 31) + letter.charCodeAt(0)) | 0;
  return (share) => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32 < share;
  };
}
