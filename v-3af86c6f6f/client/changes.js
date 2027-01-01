// What the others change on the table, for the marks around those tiles and for the pace of the bots.

import { sameSets } from './turn.js';
import { players } from './words.js';

/** The tiles that came onto the table (`laid`) and those that went to another set (`moved`), from one version of it to the next. */
export function changes(before, after) {
  const home = new Map(before.flatMap((set) => set.tiles.map((id) => [id, set.id])));
  const same = new Set(before.map((set) => set.tiles.join()));
  const laid = [];
  const moved = [];
  for (const { id, tiles } of after) {
    if (same.has(tiles.join())) continue; // it may have got another id
    for (const tile of tiles) {
      if (!home.has(tile)) laid.push(tile);
      else if (home.get(tile) !== id) moved.push(tile);
    }
  }
  return { laid, moved };
}

const KEPT = 5; // turns: with six players that is everyone else

/**
 * The turns of the others since my last one: [{ n, by, laid, moved }], the latest last. `turns` is what this gave for
 * `before`, the state that came before `state`. `kept` is for a page that was loaded again: { n, turns }, what it gave in
 * turn n of this round, or null.
 */
export function turnsSince(turns, before, state, kept = null) {
  const { phase, round, turn, you, board, laid, laidBy } = state;
  if (phase !== 'playing') return [];
  const known = before?.phase === 'playing' && before.round === round;
  if (known && before.turn.n === turn.n) return turns;
  if (known && before.turn.n === turn.n - 1) {
    const { n, playerId: by } = before.turn;
    return by === you ? [] : [...turns, { n, by, ...changes(before.board, board) }].slice(-KEPT);
  }
  if (!before && kept?.n === turn.n) return kept.turns;
  // Just come (back): only the table itself knows what happened last.
  return laidBy === null || laidBy === you ? [] : [{ n: turn.n - 1, by: laidBy, laid, moved: [] }];
}

/**
 * The marks on the tiles that friends have put down, or taken to another set, each in the friend's colour: all since my
 * last turn, with what is happening right now. Who only watches has no turn, and sees the marks of the last one.
 * `turns` is from turnsSince(). Returns ring(id) for <TableSets>.
 */
export function friendRing(state, turns) {
  const { board, draft, turn, order, you } = state;
  const changing = turn.playerId !== you && draft !== null && !sameSets(draft, board); // my own draft may still be on its way
  const now = changing ? [{ by: turn.playerId, ...changes(board, draft) }] : [];
  const before = order.includes(you) ? turns : changing ? [] : turns.filter(({ n }) => n === turn.n - 1);
  const rings = new Map();
  for (const kind of ['moved', 'laid']) { // a tile that is new and was moved on is new, and whose it was stays to be seen
    for (const { by, [kind]: tiles } of [...before, ...now]) {
      const friend = players.get(state, by);
      if (friend) for (const id of tiles) rings.set(id, `theirs ${kind} cup-${friend.cup}`);
    }
  }
  return (id) => rings.get(id) ?? '';
}
