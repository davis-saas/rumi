// Finds what a held tile is over. Reads places from the page with offsetLeft and offsetTop, which ignore
// transforms, so tiles that have stepped aside for a preview don't change the answer.

import { landingIndex, mayJoin, mayLay, mayReturn } from './turn.js';

const REACH = 12; // px around a set that still count as the set

const outside = (value, low, size) => Math.max(low - value, 0, value - low - size);

/**
 * `tip` is where the finger itself is: it points at a rack row and at the button for a new set.
 * Returns null (nowhere) or one of
 *   { kind: 'set', id, index, at, before, after }  `at` is the place among the drawn tiles where the gap opens,
 *                                                  before / after how far tiles step aside for it
 *   { kind: 'new' }
 *   { kind: 'rack', index }
 *   { kind: 'no', why }
 */
export function findTarget({ x, y, tip }, { cloth, scroller, rack, turn, tiles, grid, staying, tileWidth }) {
  const area = cloth.getBoundingClientRect();
  const shelf = rack.getBoundingClientRect();
  if (y >= area.bottom && x > shelf.left - 24 && x < shelf.right + 24) {
    if (turn && !mayReturn(turn, tiles)) return { kind: 'no', why: 'TABLE_TILE' };
    return rackTarget(x - shelf.left, tip - shelf.top, grid, staying);
  }
  if (x < area.left || x > area.right || y < area.top || y > area.bottom) return null;
  if (!turn) return { kind: 'no', why: 'NOT_YOUR_TURN' };
  if (!mayLay(turn, tiles)) return { kind: 'no', why: 'FIRST_MOVE_JOKER' };

  const strip = cloth.querySelector('.new-set')?.getBoundingClientRect();
  if (strip && tip >= strip.top) return { kind: 'new' };

  const view = scroller.getBoundingClientRect();
  const px = x - view.left + scroller.scrollLeft;
  const py = y - view.top + scroller.scrollTop;
  let nearest = null;
  let distance = REACH;
  for (const el of scroller.querySelectorAll('[data-set]')) {
    const away = Math.hypot(outside(px, el.offsetLeft, el.offsetWidth), outside(py, el.offsetTop, el.offsetHeight));
    if (away < distance) {
      nearest = el;
      distance = away;
    }
  }
  if (!nearest) return { kind: 'new' };
  if (!mayJoin(turn, nearest.dataset.set)) return distance === 0 ? { kind: 'no', why: 'FIRST_MOVE' } : { kind: 'new' };
  return setTarget(nearest, px, scroller.clientWidth, turn, tiles, tileWidth);
}

function rackTarget(x, y, grid, staying) {
  const column = Math.max(0, Math.min(grid.columns - 1, Math.floor((x + grid.gap / 2) / (grid.tile + grid.gap))));
  const row = Math.max(0, Math.min(grid.rows - 1, Math.floor(y / grid.rowPitch)));
  return { kind: 'rack', index: Math.min(staying, row * grid.columns + column) };
}

function setTarget(el, px, width, turn, tiles, tileWidth) {
  const set = turn.sets.find((s) => s.id === el.dataset.set);
  const moving = new Set(tiles);
  const rest = set.tiles.filter((id) => !moving.has(id));
  const row = el.firstElementChild;
  const middles = [...row.querySelectorAll('[data-tile]')]
    .filter((tile) => !moving.has(tile.dataset.tile))
    .map((tile) => el.offsetLeft + row.offsetLeft + tile.offsetLeft + tile.offsetWidth / 2);
  const index = middles.filter((middle) => middle < px).length;

  const lands = landingIndex(turn, rest, tiles, index);
  const at = lands < rest.length ? set.tiles.indexOf(rest[lands]) : set.tiles.length;
  const target = { kind: 'set', id: set.id, index, at, before: 0, after: 0 };

  const back = set.tiles.indexOf(tiles[0]);
  if (back >= 0 && (at === back || at === back + tiles.length)) return { ...target, at: -1 }; // where it came from
  if (at === set.tiles.length && set.tiles.length < 3) return target; // an empty place is already drawn there

  const gap = Math.min(tiles.length, 3) * (tileWidth + 2);
  const roomLeft = Math.max(0, el.offsetLeft - 3);
  const roomRight = Math.max(0, width - el.offsetLeft - el.offsetWidth - 3);
  const before = Math.max(Math.min(gap / 2, roomLeft), Math.min(gap - roomRight, gap));
  return { ...target, before, after: gap - before };
}
