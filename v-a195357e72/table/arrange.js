// Makes sets of what Search found. A plan only says how many tiles of each colour and number lie in runs and how many in
// groups; here they become sets again, and those on the table stay as they are wherever that works.

import { COLORS } from '../shared/rules.js';
import { TOP, cellOf, groupsFor, isJoker } from './search.js';

const NUMBERS = Array.from({ length: TOP }, (_, i) => i + 1);

/** The new table. The sets that were there come first, in their old order, whether they stayed as they were or not. */
export function arrange(counts, plan) {
  // What is still to be placed: the plan, and the tiles for it.
  const left = {
    runs: plan.runs.slice(), runJokers: plan.runJokers.slice(), groups: plan.groups.slice(), groupJokers: plan.groupJokers.slice(),
    ids: counts.ids.map((ids) => ids.slice()), jokerIds: counts.jokerIds.slice(),
  };
  const table = counts.sets.map((set) => (keep(left, set) ? set.tiles.map(({ id }) => id) : null));
  const changed = counts.sets.map((set, index) => ({ ...set, index })).filter(({ index }) => !table[index]);
  const runs = changed.filter(({ kind }) => kind === 'run');
  const groups = changed.filter(({ kind }) => kind === 'group');
  const sets = [
    ...COLORS.flatMap((_, color) => buildRuns(left, color, runs.filter(({ tiles }) => tiles[0].cell === cellOf(color, tiles[0].num)))),
    ...NUMBERS.flatMap((num) => buildGroups(left, num, groups.filter(({ tiles }) => tiles[0].num === num))),
  ];
  fill(left, sets);
  for (const { places, was } of sets) {
    const ids = places.map(({ id }) => id);
    if (was) table[was.index] = ids;
    else table.push(ids);
  }
  return table.filter(Boolean);
}

/** Takes a tile out of a list. Returns whether it was there. */
function take(ids, id) {
  const at = ids.indexOf(id);
  if (at >= 0) ids.splice(at, 1);
  return at >= 0;
}

/** Leaves a set of the table as it is, if the rest of the plan works without it. */
function keep(left, { kind, tiles }) {
  const isLoose = ({ id }) => left.jokerIds.includes(id); // a joker that counts as the tile it stands for is not
  const count = (sign) => {
    for (const tile of tiles) {
      const { cell, num } = tile;
      if (kind === 'run') {
        left.runs[cell] += sign;
        if (isLoose(tile)) left.runJokers[cell] += sign;
      } else if (isLoose(tile)) left.groupJokers[num] += sign;
      else left.groups[cell] += sign;
    }
  };
  const { num, cell } = tiles[0];
  const planned = kind === 'run'
    ? tiles.every((tile) => (isLoose(tile) ? left.runJokers[tile.cell] > 0 : left.runs[tile.cell] > left.runJokers[tile.cell]))
    : tiles.filter(isLoose).length <= left.groupJokers[num] && tiles.every((tile) => isLoose(tile) || left.groups[tile.cell] > 0);
  if (!planned) return false;
  count(-1);
  if (kind === 'run' ? runsStand(left, cell - num) : countGroups(left, num) >= 0) {
    for (const tile of tiles) if (!take(left.jokerIds, tile.id)) take(left.ids[tile.cell], tile.id);
    return true;
  }
  count(1);
  return false;
}

/** Whether what is left of one colour can be runs, by the same rules as in Search. `row` is where its cells begin. */
function runsStand({ runs, runJokers }, row) {
  let ones = 0;
  let twos = 0;
  let long = 0;
  let bare = 0; // 1 while a short run has only jokers
  for (const num of NUMBERS) {
    const more = runs[row + num] - ones - twos;
    const numbered = runs[row + num] - runJokers[row + num];
    if (more < 0 || (bare && numbered === 0 && ones === 0)) return false;
    const on = Math.min(long, more);
    bare = numbered - bare < more - on ? 1 : 0;
    [ones, twos, long] = [more - on, ones, twos + on];
  }
  return ones + twos === 0;
}

const perColor = (left, num) => COLORS.map((_, color) => left.groups[cellOf(color, num)]);

function countGroups(left, num) {
  const tiles = perColor(left, num);
  return groupsFor(tiles.reduce((a, b) => a + b), Math.max(...tiles), left.groupJokers[num]);
}

const firstOf = ({ tiles }) => tiles[0].num;
const lastOf = ({ tiles }) => tiles[tiles.length - 1].num;
const holds = (set, num) => firstOf(set) <= num && num <= lastOf(set);

/**
 * The runs of one colour, as { places, was }: a place { cell, num, id } per tile, still without ids, and the set of the
 * table it goes on from, or null. `old` are the runs of that colour that could not stay as they were.
 */
function buildRuns(left, color, old) {
  const done = [];
  const open = []; // { start, end, was }
  for (const num of NUMBERS) {
    const tiles = left.runs[cellOf(color, num)];
    // Runs that are too short to end go on first, then those that went on here before.
    const claim = ({ start, was }) => (num - start < 3 ? 2 : was && holds(was, num) ? 1 : 0);
    open.sort((a, b) => claim(b) - claim(a));
    done.push(...open.splice(tiles));
    for (const run of open) run.end = num;
    while (open.length < tiles) {
      const was = old.find((set) => holds(set, num) && !open.some((run) => run.was === set));
      open.push({ start: num, end: num, was });
    }
  }
  const runs = [...done, ...open].flatMap((run) => split(run, old));

  const heirs = new Map(); // run -> the old one it goes on from: the one it shares most with
  for (const set of old) {
    const shared = (run) => (heirs.has(run) ? 0 : Math.min(run.end, lastOf(set)) - Math.max(run.start, firstOf(set)) + 1);
    const heir = runs.reduce((best, run) => (shared(run) > (best ? shared(best) : 0) ? run : best), null);
    if (heir) heirs.set(heir, set);
  }
  return runs.map((run) => ({
    was: heirs.get(run) ?? null,
    places: NUMBERS.slice(run.start - 1, run.end).map((num) => ({ cell: cellOf(color, num), num, isRun: true, id: null })),
  }));
}

/** Cuts a run where two sets of the table would grow together for no reason. */
function split(run, old) {
  const inside = old.filter((set) => firstOf(set) >= run.start && lastOf(set) <= run.end).sort((a, b) => firstOf(a) - firstOf(b));
  const next = inside.find((set) => firstOf(set) > lastOf(inside[0]));
  if (!next) return [run];
  return [{ ...run, end: firstOf(next) - 1 }, ...split({ ...run, start: firstOf(next) }, old)];
}

/** The same for the groups of one number. The place of a joker has no cell, since it can stand for more than one colour. */
function buildGroups(left, num, old) {
  const size = countGroups(left, num);
  const tiles = perColor(left, num);
  const share = (seeds) => {
    const groups = Array.from({ length: size }, (_, i) => ({ was: seeds[i] ?? null, places: [] }));
    tiles.forEach((many, color) => {
      const cell = cellOf(color, num);
      const had = ({ was }) => Number(was?.tiles.some((tile) => tile.cell === cell && !isJoker(tile.id)) ?? false);
      const order = groups.slice().sort((a, b) => had(b) - had(a) || a.places.length - b.places.length);
      for (const { places } of order.slice(0, many)) places.push({ cell, num, isRun: false, id: null });
    });
    for (let jokers = left.groupJokers[num]; jokers > 0; jokers--) {
      const smallest = groups.reduce((a, b) => (b.places.length < a.places.length ? b : a));
      smallest.places.push({ cell: null, num, isRun: false, id: null });
    }
    const stands = ({ places }) => places.length >= 3 && places.length <= 4 && places.some(({ cell }) => cell !== null);
    return groups.every(stands) ? groups : null;
  };
  return share(old) ?? share([]); // without regard to the old ones the tiles always spread evenly
}

/** Puts a tile into every place: first those that stay where they were, then the others. */
function fill(left, sets) {
  const put = (place, id) => {
    place.id = id;
    const isLoose = take(left.jokerIds, id);
    if (!isLoose) take(left.ids[place.cell], id);
    if (place.isRun) left.runs[place.cell]--;
    if (place.isRun && isLoose) left.runJokers[place.cell]--;
  };
  const canStay = ({ cell, isRun }, tile) => {
    if (left.jokerIds.includes(tile.id)) return isRun ? left.runJokers[cell] > 0 : cell === null;
    return cell === tile.cell && left.ids[cell].includes(tile.id) && (!isRun || left.runs[cell] > left.runJokers[cell]);
  };
  for (const { places, was } of sets) {
    for (const tile of was?.tiles ?? []) {
      const place = places.find((one) => !one.id && one.num === tile.num && canStay(one, tile));
      if (place) put(place, tile.id);
    }
  }
  // New sets first: a joker that was freed may only go there.
  for (const { places } of sets.slice().sort((a, b) => Boolean(a.was) - Boolean(b.was))) {
    for (const place of places) {
      if (place.id) continue;
      const isJokers = place.cell === null || (place.isRun && left.runJokers[place.cell] > 0);
      put(place, isJokers ? left.jokerIds[0] : left.ids[place.cell][0]);
    }
  }
  mixJokers(sets);
}

/** Jokers alone are no run: if there is one, a joker changes places with its number in another run. */
function mixJokers(sets) {
  for (const { places } of sets) {
    if (places.some(({ id }) => !isJoker(id))) continue;
    for (const place of places) {
      const twin = sets.flatMap((set) => set.places).find(({ cell, isRun, id }) => isRun && cell === place.cell && !isJoker(id));
      if (!twin) continue;
      [place.id, twin.id] = [twin.id, place.id];
      break;
    }
  }
}
