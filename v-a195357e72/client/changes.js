// What the others change on the table, for the marks around those tiles and for the pace of the bots.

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
 * `before`, the state that came before `state`.
 */
export function turnsSince(turns, before, state) {
  const { phase, round, turn, you, board, laid, laidBy } = state;
  if (phase !== 'playing') return [];
  const known = before?.phase === 'playing' && before.round === round;
  if (known && before.turn.n === turn.n) return turns;
  if (known && before.turn.n === turn.n - 1) {
    const { n, playerId: by } = before.turn;
    return by === you ? [] : [...turns, { n, by, ...changes(before.board, board) }].slice(-KEPT);
  }
  // Just come (back): only the table itself knows what happened last.
  return laidBy === null || laidBy === you ? [] : [{ n: turn.n - 1, by: laidBy, laid, moved: [] }];
}
