// The search behind the bots: which tiles can lie on the table together, and how many of the rack go down that way.
//
// It goes through the numbers from 1 to 13, and through the colours of each, and decides for every tile whether it lies
// in a run, in a group or stays on the rack. All it has to remember on the way are the runs still open: per colour, how
// many have one tile, two, or three and more. Ways that leave the same runs open are one way, and only the best goes on.
//
// Tiles are counted in cells, one for each colour and number: cellOf(color, num), with a colour's place in COLORS.

import { COLORS, FIRST_MOVE_POINTS, analyzeSet, parseTile } from '../shared/rules.js';

export const TOP = 13;
const ROW = TOP + 1;
const CELLS = COLORS.length * ROW;
export const cellOf = (color, num) => color * ROW + num;
export const isJoker = (id) => id[0] === 'J';

const JOKER = 1.5; // a joker from the rack is worth keeping, unless it brings down more tiles than this

// What a way is worth: a tile more beats any points, and a point more beats any order on the table.
const TILE = 1 << 18;
const POINT = 1 << 8;

const WIDTH = 3000; // how many ways go on from one step to the next
const NODES = 1 << 18; // enough for that many in all 65 steps, and those that are dropped again
const SLOTS = 1 << 16;
const LEVELS = 512;

const jokersLaid = (open) => (open >> 24) & 7;

/**
 * Counts the tiles of a table and a rack for Search and arrange().
 *   table, all           per cell: how many tiles have to lie on the table, and the same with those from the rack
 *   runs, groups         per cell: how many tiles of the table lie in runs, and in groups
 *   runJokers            per cell of a run: the jokers that lie there. groupJokers: the same per number for groups
 *   jokers, tableJokers  how many jokers there are, and how many of them have to lie on the table
 *   mine                 how many tiles are on the rack, without jokers
 *   ids, jokerIds        the tiles themselves, those of the table first. sets: the sets of the table, see readCells
 * With `still` the jokers on the table are nothing but the tiles they stand for.
 */
export function countTiles(board, rack, still = false) {
  const perCell = () => new Uint8Array(CELLS);
  const counts = {
    table: perCell(), all: perCell(), runs: perCell(), groups: perCell(), runJokers: perCell(), groupJokers: new Uint8Array(ROW),
    jokers: 0, tableJokers: 0, mine: 0, ids: Array.from({ length: CELLS }, () => []), jokerIds: [], sets: board.map(readCells),
  };
  const { table, all, ids, jokerIds } = counts;
  for (const { kind, tiles } of counts.sets) {
    for (const { id, cell, num } of tiles) {
      if (isJoker(id) && !still) {
        counts.tableJokers++;
        jokerIds.push(id);
        if (kind === 'run') counts.runJokers[cell]++;
        else counts.groupJokers[num]++;
      } else {
        table[cell]++;
        all[cell]++;
        ids[cell].push(id);
        counts[kind === 'run' ? 'runs' : 'groups'][cell]++;
      }
    }
  }
  for (const id of rack) {
    if (isJoker(id)) {
      jokerIds.push(id);
    } else {
      const { color, num } = parseTile(id);
      const cell = cellOf(COLORS.indexOf(color), num);
      counts.mine++;
      all[cell]++;
      ids[cell].push(id);
    }
  }
  counts.jokers = jokerIds.length;
  return counts;
}

/** A set as { kind, tiles: [{ id, num, cell }] }: what its tiles stand for. A joker in a group stands for the first colour missing. */
function readCells(ids) {
  const { kind, values } = analyzeSet(ids);
  const colors = ids.map((id) => COLORS.indexOf(id[0]));
  const missing = COLORS.map((_, color) => color).filter((color) => !colors.includes(color));
  const own = colors.find((color) => color >= 0);
  const colorAt = (i) => (colors[i] >= 0 ? colors[i] : kind === 'run' ? own : missing.shift());
  return { kind, tiles: ids.map((id, i) => ({ id, num: values[i], cell: cellOf(colorAt(i), values[i]) })) };
}

/** How many groups so many tiles of one number make at least, -1 if they can't. `most` of them have the same colour. */
export function groupsFor(tiles, most, jokers) {
  const all = tiles + jokers;
  const groups = Math.max(most, Math.ceil(all / 4));
  return groups * 3 <= all && groups <= tiles ? groups : -1;
}

/** How many open runs are too short to end. */
function unfinished(open) {
  let runs = 0;
  for (let lengths = open & 0xffffff; lengths > 0; lengths >>= 6) runs += (lengths & 3) + ((lengths >> 2) & 3);
  return runs;
}

/** One search at a time, as many as you like after each other. It never takes long: with too many ways the poorest are dropped. */
export class Search {
  constructor() {
    const column = (size) => new Int32Array(size);
    // Every way is a row in these columns. The ways of one step lie together, from `start` to `end`.
    this.open = column(NODES); // the open runs, 6 bits per colour; the jokers laid; a bit per colour if a short run has only jokers
    this.here = column(NODES); // the tiles in groups of this number, how many of one colour at most, and the points of a first move
    this.value = column(NODES);
    this.from = column(NODES); // the way it goes on from
    this.step = column(NODES); // and what was laid
    this.score = new Int16Array(NODES);
    this.levels = column(LEVELS);
    // Finds a way of this step by what it leaves open.
    this.slots = column(SLOTS);
    this.usedIn = column(SLOTS);
    this.steps = 0;
    this.work = 0; // ways looked at so far, in all searches
    this.cut = false; // whether the last search had to drop ways that might have been better
  }

  /**
   * The best way to lay tiles, or null if none is worth more than `floor`: { worth, runs, runJokers, groups, groupJokers },
   * counted as in countTiles(). `worth` is the number of tiles from the rack, less for jokers, or Infinity if all go down.
   * With `opening` it has to be worth 30 points. No joker goes to a `banned` place: a cell for runs, minus the number for groups.
   */
  best(counts, { opening = false, banned = new Set(), floor = 0 } = {}) {
    Object.assign(this, { counts, opening, banned, floor, cut: false, start: 0, end: 0, seen: 0 });
    this.steps++;
    this.#add(0, 0, 0, -1, 0);
    for (let num = 1; num <= TOP; num++) {
      for (let color = 0; color < COLORS.length; color++) {
        this.seen += counts.all[cellOf(color, num)] - counts.table[cellOf(color, num)];
        this.#lay(color, num);
        this.#narrow();
      }
      this.#closeGroups(num);
      this.#narrow();
    }
    return this.#pick();
  }

  /** Begins a step. Returns where the ways of the last one lie. */
  #next() {
    const last = [this.start, this.end];
    this.start = this.end;
    this.steps++;
    return last;
  }

  /** Every way to lay the tiles of one cell. */
  #lay(color, num) {
    const { counts, opening } = this;
    const cell = cellOf(color, num);
    const must = counts.table[cell];
    const may = counts.all[cell];
    const next = num < TOP ? counts.all[cell + 1] : 0;
    const afterNext = num < TOP - 1 ? counts.all[cell + 2] : 0;
    const wasInRuns = counts.runs[cell];
    const wasInGroups = counts.groups[cell];
    const jokersHere = counts.runJokers[cell];
    const jokerFits = !this.banned.has(cell);
    const colors = COLORS.filter((_, other) => counts.all[cellOf(other, num)] > 0).length;
    const mostInGroups = colors + counts.jokers >= 3 ? may : 0;
    const shift = color * 6;

    const [first, end] = this.#next();
    for (let way = first; way < end; way++) {
      const open = this.open[way];
      const here = this.here[way];
      const left = counts.jokers - jokersLaid(open);
      const ones = (open >> shift) & 3;
      const twos = (open >> (shift + 2)) & 3;
      const long = (open >> (shift + 4)) & 3;
      const short = ones + twos;
      const bare = (open >> (27 + color)) & 1;
      for (let inGroups = 0; inGroups <= mostInGroups; inGroups++) {
        for (let inRuns = Math.max(short, must - inGroups); inRuns <= may - inGroups + left; inRuns++) {
          // Short runs have to go on. Then long ones do: that is never worse than beginning a new one.
          const on = Math.min(long, inRuns - short);
          const fresh = inRuns - short - on;
          if (fresh > 3 || twos + on > 3 || (fresh > 0 && num > TOP - 2)) break;
          const laid = inRuns + inGroups;
          const most = Math.min(left, inRuns, laid - must);
          for (let jokers = Math.max(0, laid - may); jokers <= most && (jokers === 0 || jokerFits); jokers++) {
            // Runs that are still short need tiles to come.
            const spare = left - jokers;
            if (num === TOP ? ones > 0 : fresh + ones > next + spare || fresh > (num === TOP - 1 ? 0 : afterNext + spare)) continue;
            const numbered = inRuns - jokers;
            if (bare && numbered === 0 && ones === 0) continue; // a third one: jokers alone are no run
            const stillBare = numbered - bare < fresh ? 1 : 0;
            const mayGoOn = num === TOP ? 0 : Math.min(3, twos + on, next + spare - fresh - ones);
            const lengths = fresh | (ones << 2) | (mayGoOn << 4);
            const moved = Math.max(0, wasInRuns - numbered) + Math.max(0, wasInGroups - inGroups) + Math.max(0, jokersHere - jokers);
            const points = opening ? Math.min(FIRST_MOVE_POINTS, (here >> 7) + laid * num) : 0;
            this.#add(
              (open & ~(63 << shift) & ~(1 << (27 + color))) + (lengths << shift) + (jokers << 24) + (stillBare << (27 + color)),
              ((here & 15) + inGroups) | (Math.max((here >> 4) & 7, inGroups) << 4) | (points << 7),
              this.value[way] + (laid - jokers - must) * (TILE + num * POINT) + (opening ? jokers * num * POINT : 0) - moved,
              way,
              inRuns | (inGroups << 4) | (jokers << 8),
            );
          }
        }
      }
    }
  }

  /** All colours of a number are laid: keeps the ways whose groups can stand, with jokers where they help. */
  #closeGroups(num) {
    const { counts, opening } = this;
    const jokersHere = counts.groupJokers[num];
    const jokerFits = !this.banned.has(-num);
    const [first, end] = this.#next();
    for (let way = first; way < end; way++) {
      const open = this.open[way];
      const here = this.here[way];
      const inGroups = here & 15;
      const most = inGroups > 0 && jokerFits ? counts.jokers - jokersLaid(open) : 0;
      for (let jokers = 0; jokers <= most; jokers++) {
        if (groupsFor(inGroups, (here >> 4) & 7, jokers) < 0) continue;
        const points = opening ? Math.min(FIRST_MOVE_POINTS, (here >> 7) + jokers * num) : 0;
        const value = this.value[way] + (opening ? jokers * num * POINT : 0) - Math.max(0, jokersHere - jokers);
        this.#add(open + (jokers << 24), points << 7, value, way, jokers);
      }
    }
  }

  /** Adds a way to this step, unless one that is as good leads to the same. */
  #add(open, here, value, from, step) {
    this.work++;
    let slot = Math.imul(open, 0x9e3779b1) ^ Math.imul(here + 1, 0x85ebca6b);
    slot = (slot ^ (slot >>> 15)) & (SLOTS - 1);
    for (; this.usedIn[slot] === this.steps; slot = (slot + 1) & (SLOTS - 1)) {
      const way = this.slots[slot];
      if (this.open[way] !== open || this.here[way] !== here) continue;
      if (value > this.value[way]) {
        this.value[way] = value;
        this.from[way] = from;
        this.step[way] = step;
      }
      return;
    }
    if (this.end === NODES || this.end - this.start > SLOTS / 2) {
      this.cut = true;
      return;
    }
    const way = this.end++;
    this.usedIn[slot] = this.steps;
    this.slots[slot] = way;
    this.open[way] = open;
    this.here[way] = here;
    this.value[way] = value;
    this.from[way] = from;
    this.step[way] = step;
  }

  /** Tiles from the rack laid so far. What was moved counts down from the next full tile, but never as far as a point. */
  #laid(way) {
    return Math.floor((this.value[way] + POINT) / TILE);
  }

  /** Drops the ways that can't be worth more than `floor` any more, and if there are still too many, the poorest. */
  #narrow() {
    const { score, levels, counts, floor, seen, start } = this;
    const rest = counts.mine - seen;
    levels.fill(0);
    let ways = 0;
    for (let way = start; way < this.end; way++) {
      const laid = this.#laid(way);
      const jokers = Math.max(0, jokersLaid(this.open[way]) - counts.tableJokers);
      if (laid < seen && laid + rest - JOKER * jokers <= floor) {
        score[way] = -1;
        continue;
      }
      const moved = -this.value[way] & (POINT - 1);
      score[way] = Math.max(0, LEVELS / 2 + 2 * laid - 2 * unfinished(this.open[way]) - 3 * jokers - moved);
      levels[score[way]]++;
      ways++;
    }

    let room = Math.min(WIDTH, (2 * WIDTH) / counts.jokers); // every joker makes more of each way
    let level = ways > room ? LEVELS - 1 : 0; // nobody has to go if there is room for all
    for (; level > 0 && levels[level] <= room; level--) room -= levels[level];
    let end = start;
    for (let way = start; way < this.end; way++) {
      if (score[way] < 0) continue;
      if (score[way] < level || (score[way] === level && room-- < 1)) {
        this.cut = true;
        continue;
      }
      for (const column of [this.open, this.here, this.value, this.from, this.step]) column[end] = column[way];
      end++;
    }
    this.end = end;
  }

  /** The best of the ways that came through to the end. */
  #pick() {
    const { counts, opening } = this;
    let best = -1;
    let worth = this.floor;
    for (let way = this.start; way < this.end; way++) {
      const jokers = jokersLaid(this.open[way]) - counts.tableJokers;
      if (jokers < 0 || (opening && this.here[way] >> 7 < FIRST_MOVE_POINTS)) continue;
      const laid = this.#laid(way);
      const out = laid === counts.mine && jokers === counts.jokers - counts.tableJokers && laid + jokers > 0;
      const its = out ? Infinity : laid - JOKER * jokers;
      if (its > worth || (its === worth && best >= 0 && this.value[way] > this.value[best])) [best, worth] = [way, its];
    }
    return best < 0 ? null : { worth, ...this.#trace(best) };
  }

  /** Goes back from the last step to the first, and collects what was laid. */
  #trace(way) {
    const perCell = () => new Uint8Array(CELLS);
    const plan = { runs: perCell(), runJokers: perCell(), groups: perCell(), groupJokers: new Uint8Array(ROW) };
    for (let num = TOP; num >= 1; num--) {
      plan.groupJokers[num] = this.step[way];
      way = this.from[way];
      for (let color = COLORS.length - 1; color >= 0; color--) {
        const cell = cellOf(color, num);
        const step = this.step[way];
        plan.runs[cell] = step & 15;
        plan.groups[cell] = (step >> 4) & 15;
        plan.runJokers[cell] = step >> 8;
        way = this.from[way];
      }
    }
    return plan;
  }
}
