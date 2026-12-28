// Works out how large tiles can be. Pure arithmetic, no DOM.

export const TILE_RATIO = 1.34; // height / width
export const TILE_GAP = 2;
export const SET_PAD = 3;
const NOTE_HEIGHT = 21;

export const tileHeight = (width) => Math.round(width * TILE_RATIO);

/**
 * The width of the words under a set, a little more than any font needs. The page gives them exactly this much, so
 * that the sets fill the rows on screen as they do here. A few pixels off and a row too many would be out of sight.
 */
export const noteWidth = (words) => Math.ceil(words.length * 7.2) + 8;

/** How many tile places a set takes up: short sets show the empty places they still need. */
export const places = (count) => Math.max(3, count);

/** A long run that doesn't fit the table at the common size gets smaller tiles of its own. */
export function setTile(count, tile, width) {
  const room = Math.floor((width - 2 * SET_PAD + TILE_GAP) / places(count)) - TILE_GAP;
  return Math.max(16, Math.min(tile, room));
}

function rowsHeight({ width, sets, tile, gapX, gapY }) {
  let total = 0;
  let row = 0;
  let used = 0;
  for (const set of sets) {
    const w = setTile(set.count, tile, width);
    const tiles = places(set.count) * (w + TILE_GAP) - TILE_GAP;
    const wide = Math.max(tiles, set.note ? noteWidth(set.note) : 0) + 2 * SET_PAD;
    const high = tileHeight(w) + 2 * SET_PAD + (set.note ? NOTE_HEIGHT : 0);
    if (used > 0 && used + gapX + wide > width) {
      total += row + gapY;
      used = 0;
      row = 0;
    }
    used += (used > 0 ? gapX : 0) + wide;
    row = Math.max(row, high);
  }
  return total + row;
}

export const tableGaps = (tile) => ({
  gapX: Math.round(Math.max(6, tile * 0.34)),
  gapY: Math.round(Math.max(5, tile * 0.3)),
});

/**
 * The largest tile width at which every set is visible. Below `min` the table scrolls instead.
 * `spare` is the height left over.
 */
export function tableLayout({ width, height, sets, max = 40, min = 24 }) {
  for (let tile = max; tile >= min; tile--) {
    const gaps = tableGaps(tile);
    const spare = height - rowsHeight({ width, sets, tile, ...gaps });
    if (spare >= 0) return { tile, ...gaps, scrolls: false, spare };
  }
  return { tile: min, ...tableGaps(min), scrolls: true, spare: 0 };
}

/**
 * Where to scroll so that something from `top` to `bottom` can be seen, or null if it already can.
 * `above` and `below` are strips at the edges of the view that are covered.
 */
export function scrollFor({ top, bottom }, { scrollTop, height }, { above, below }) {
  if (top - above < scrollTop) return Math.max(0, top - above);
  if (bottom + below > scrollTop + height) return bottom + below - height;
  return null;
}

export const RAIL = 9; // the strip under each row of rack tiles, with its small gap

const ROW_GAP = 8;

/** The largest tiles that hold the rack in at most `maxRows` rows, or null if even the smallest don't. */
function rackInRows({ width, height, count, max, min }, maxRows) {
  for (let tile = max; tile >= min; tile--) {
    const gap = tile >= 38 ? 5 : 3;
    const rowsThatFit = Math.min(maxRows, Math.floor((height + ROW_GAP) / (tileHeight(tile) + RAIL + ROW_GAP)));
    const columnsThatFit = Math.floor((width + gap) / (tile + gap));
    if (rowsThatFit * columnsThatFit < count) continue;
    const columns = Math.min(columnsThatFit, Math.max(7, Math.ceil(count / rowsThatFit)));
    return { tile, gap, rowGap: ROW_GAP, columns, rows: Math.max(1, Math.ceil(count / columns)) };
  }
  return null;
}

/** Tile width, columns and rows for a rack of `count` tiles in the space there is. */
export function rackLayout({ width, height, count, max = 46, min = 24 }) {
  const space = { width, height, count, max, min };
  const largest = rackInRows(space, Infinity);
  if (!largest) {
    const columns = Math.max(1, Math.floor((width + 3) / (min + 3)));
    return { tile: min, gap: 3, rowGap: ROW_GAP, columns, rows: Math.ceil(count / columns) };
  }
  // One row less gives the table that much more room. Worth it if the tiles stay nearly as large.
  for (let rows = 1; rows < largest.rows; rows++) {
    const lower = rackInRows(space, rows);
    if (lower && lower.tile >= largest.tile * 0.9) return lower;
  }
  return largest;
}
