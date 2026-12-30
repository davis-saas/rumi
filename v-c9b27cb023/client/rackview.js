// The player's rack: a grid of tiles on rails, with a gold bracket around sets that are ready to play.

import { html } from '../vendor/preact.js';
import { readySets } from '../shared/rules.js';
import { RAIL, tileHeight } from './layout.js';
import { TileButton } from './parts.js';
import { tileName } from './words.js';

export const rackGrid = (layout) => ({ ...layout, rowPitch: tileHeight(layout.tile) + RAIL + layout.rowGap });

/** What the rack shows, cell by cell: a tile, or an open place for the tiles being held. */
function cellsFor({ hand, held, target }) {
  if (target?.kind === 'rack') {
    const rest = hand.filter((id) => !held.includes(id));
    return [...rest.slice(0, target.index), ...held.map((id) => ({ slot: id })), ...rest.slice(target.index)];
  }
  return hand.map((id) => (held.includes(id) ? { slot: id } : id));
}

/** Ready sets by cell. A tile held over the rack counts as if it were already there. */
function brackets(cells, countHeld) {
  const found = [];
  let start = 0;
  let run = [];
  const flush = () => {
    for (const set of readySets(run)) found.push({ start: start + set.start, end: start + set.end, points: set.points, tiles: run.slice(set.start, set.end) });
    run = [];
  };
  cells.forEach((cell, i) => {
    const id = typeof cell === 'string' ? cell : countHeld ? cell.slot : null;
    if (id === null) { flush(); return; }
    if (run.length === 0) start = i;
    run.push(id);
  });
  flush();
  return found;
}

/** A set can run over the end of a row; then its bracket is drawn in pieces. */
function pieces({ start, end }, columns) {
  const out = [];
  for (let from = start; from < end; ) {
    const row = Math.floor(from / columns);
    const to = Math.min(end, (row + 1) * columns);
    out.push({ row, column: from - row * columns, length: to - from, opens: from === start, closes: to === end });
    from = to;
  }
  return out;
}

const LABEL = 100; // px that "Play 33 points" takes, with a little air

export function Rack({ grid, hand, held, target, selected, fresh, cursor, armed, onTile, onLay, onEmpty }) {
  const cells = cellsFor({ hand, held, target });
  const { tile, gap, columns, rows, rowPitch } = grid;
  const width = columns * (tile + gap) - gap;
  const high = tileHeight(tile);
  const ready = brackets(cells, target?.kind === 'rack');

  return html`
    <div class="rack ${target?.kind === 'rack' ? 'target' : ''}" role="group" aria-label="Your tiles" onClick=${onEmpty}
      style=${{ '--tw': `${tile}px`, '--th': `${high}px`, '--gap': `${gap}px`, '--columns': columns, '--pitch': `${rowPitch}px`, width: `${width}px`, height: `${rows * rowPitch - grid.rowGap}px` }}>
      ${Array.from({ length: rows }, (_, row) => html`<span class="rail" style=${{ top: `${row * rowPitch + high + 5}px` }} />`)}
      ${ready.map((set) => {
        const parts = pieces(set, columns);
        const widest = parts.reduce((a, b) => (b.length > a.length ? b : a));
        const words = `${set.points} ${set.points === 1 ? 'point' : 'points'}`;
        // Small tiles and another ready set right beside this one: its label needs that room.
        const tight = widest.length * (tile + gap) < LABEL && ready.some((other) => other.end === set.start || other.start === set.end);
        return parts.map((part) => html`
          <span class="bracket ${armed ? 'armed' : ''} ${part.opens ? 'opens' : ''} ${part.closes ? 'closes' : ''}"
            style=${{ left: `${part.column * (tile + gap)}px`, top: `${part.row * rowPitch}px`, width: `${part.length * (tile + gap) - gap}px` }}>
            ${part === widest && (onLay
              ? html`<button type="button" class="points" tabindex="-1" aria-label="Lay down this set, ${words}" onClick=${(e) => { e.stopPropagation(); onLay(set.tiles, e); }}>${part.length > 2 ? `Play ${tight ? set.points : words}` : set.points}</button>`
              : html`<span class="points">${part.length > 1 ? words : set.points}</span>`)}
          </span>`);
      })}
      ${cells.map((cell, i) => {
        const place = { left: `${(i % columns) * (tile + gap)}px`, top: `${Math.floor(i / columns) * rowPitch}px` };
        if (typeof cell !== 'string') return html`<span key="slot-${cell.slot}" class="place" style=${place} />`;
        return html`<${TileButton} key=${cell} id=${cell} style=${place}
          class="${selected.has(cell) ? 'selected' : ''} ${fresh.has(cell) ? 'fresh' : ''}"
          label=${fresh.has(cell) ? `${tileName(cell)}, new` : undefined} aria-pressed=${selected.has(cell) ? 'true' : 'false'} tabindex=${cursor === cell ? 0 : -1}
          onClick=${(e) => { e.stopPropagation(); onTile(cell, e); }} />`;
      })}
    </div>`;
}
