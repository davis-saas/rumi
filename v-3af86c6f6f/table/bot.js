// What a bot would do: the head only. It is given what a player at the table can see, and gives back the table it would
// leave. It keeps no memory and rolls no dice, so the same position always gets the same answer.

import { analyzeSet, normalizeSet, sortByColor, validateTurn } from '../shared/rules.js';
import { arrange } from './arrange.js';
import { Search, countTiles, isJoker } from './search.js';

const ENOUGH = 700_000; // ways looked at, about 25 ms on a computer: from here on no new search begins
const NEWEST = 10; // how many sets the medium level looks at when it rearranges: of a big table, those that came last

/**
 * The table a bot would end its turn with, or null if it draws a tile.
 * rack: tile ids. board: the sets on the table when the turn began, as arrays of tile ids. level: 'easy', 'medium' or 'hard'.
 */
export function choosePlay({ rack, board, opened, level }) {
  const turn = { rack, board, opened };
  if (level === 'hard') return hard(turn);
  return level === 'medium' ? medium(turn) : easy(turn);
}

const verdict = ({ rack, board, opened }, after) => validateTurn({ before: board, after, rack, opened });

/** What is still on the rack with this table. */
function handOf({ rack }, table) {
  const laid = new Set(table.flat());
  return rack.filter((id) => !laid.has(id));
}

/** What may be laid now: no jokers in a first move. */
const usable = ({ rack, opened }) => (opened ? rack : rack.filter((id) => !isJoker(id)));

/** Lays as many tiles as it can, with the whole table rearranged if that helps. A first move leaves the table as it is. */
function hard(turn) {
  const { board, opened } = turn;
  const counts = countTiles(opened ? board : [], usable(turn));
  const plan = findPlan(new Search(), counts, { opening: !opened });
  return plan && [...(opened ? [] : board), ...arrange(counts, plan)];
}

/** Looks a second time if ways were dropped: those that can't get better than the first plan are out of the way by then. */
function findPlan(search, counts, options) {
  const plan = search.best(counts, options);
  if (!plan || !search.cut || plan.worth === Infinity || search.work > ENOUGH) return plan;
  return search.best(counts, { ...options, floor: plan.worth }) ?? plan;
}

const withSet = (table, at, ids) => table.map((set, i) => (i === at ? ids : set));

/**
 * Plays like a good friend: lays what it has, adds what fits, and rearranges one or two sets at a time, as often as that
 * helps. It has no eye for what takes more sets than that, nor for the older ones on a big table.
 */
function medium(turn) {
  const { board, opened } = turn;
  if (!opened) return hard(turn); // the rack alone holds no secrets
  const search = new Search();
  const everything = () => true;
  const own = idea(turn, board, [[]], search) ?? board;
  // Before anything clever: it never overlooks that it can simply go out.
  const out = [easy(turn), finish(turn, own, everything)].find((after) => after && handOf(turn, after).length === 0);
  if (out) return out;

  let table = own;
  for (let next = own; next; next = rearranged(turn, table, search)) table = next;
  table = finish(turn, table, everything);
  return table === board ? null : table;
}

/** The table after the best idea with one of its sets, or else with two, null if there is none. */
function rearranged(turn, table, search) {
  const sets = table.slice(-NEWEST);
  const pairs = sets.flatMap((set, i) => sets.slice(i + 1).map((other) => [set, other]));
  return idea(turn, table, sets.map((set) => [set]), search) ?? idea(turn, table, pairs, search);
}

/** Tries to lay tiles with each of these choices of sets, while the others stay as they are. Gives the table with most of them. */
function idea(turn, table, choices, search) {
  const hand = handOf(turn, table);
  let best = null;
  let floor = 0;
  for (const chosen of choices) {
    if (search.work > ENOUGH) break;
    const counts = countTiles(chosen, hand);
    const plan = search.best(counts, { floor });
    if (!plan) continue;
    const next = [...table.filter((set) => !chosen.includes(set)), ...arrange(counts, plan)];
    if (verdict(turn, next).ok) [best, floor] = [next, plan.worth];
  }
  return best;
}

/**
 * Plays like a relaxed friend: lays the sets on its rack, adds tiles to the table where they fit, and now and then takes
 * one tile from a set that can spare it. It overlooks something here and there, but never that it can go out.
 */
function easy(turn) {
  const { rack, board, opened } = turn;
  const notices = attention([...rack, ...board.flat()]);
  const counts = countTiles([], usable(turn));
  const plan = new Search().best(counts, { opening: !opened });
  const own = plan ? arrange(counts, plan) : [];
  if (plan?.worth === Infinity) return [...board, ...own];
  if (!opened) return plan && notices(0.9) ? [...board, ...own] : null;

  const table = finish(turn, [...board, ...own.filter(() => notices(0.9))], notices);
  return handOf(turn, table).length < rack.length ? table : null;
}

/** Adds the tiles that fit, and takes one from a set that can spare it. What it doesn't notice stays as it is. */
function finish(turn, table, notices) {
  const change = (next) => { if (next && verdict(turn, next).ok) table = next; };
  for (const id of sortByColor(handOf(turn, table))) {
    if (isJoker(id) ? handOf(turn, table).length === 1 : notices(0.8)) change(withTile(table, id));
  }
  if (notices(0.5)) change(withLoan(table, handOf(turn, table)));
  return table;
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
