// The order of the tiles on the player's own rack. It lives only in this browser.
// An order lists every tile the player holds, including tiles they have laid on the table this turn,
// so a tile that comes back returns to its old place.

import { sortByColor, sortByNumber } from '../shared/rules.js';

const same = (a, b) => a.length === b.length && a.every((id, i) => id === b[i]);

/** Brings a remembered order in line with the tiles the server says we hold. */
export function arrange(order, rack) {
  const held = new Set(rack);
  const kept = order.filter((id) => held.has(id));
  const known = new Set(kept);
  const added = rack.filter((id) => !known.has(id));
  if (added.length === 0) return same(kept, order) ? order : kept;
  // A rack that is still sorted stays sorted; one arranged by hand gets new tiles at the end.
  const all = [...kept, ...added];
  if (same(kept, sortByColor(kept))) return sortByColor(all);
  if (same(kept, sortByNumber(kept))) return sortByNumber(all);
  return all;
}

/** Sorts by colour, or by number if it already is by colour. */
export function nextSort(order) {
  const byColor = sortByColor(order);
  return same(byColor, order) ? sortByNumber(order) : byColor;
}

/** Moves tiles so the first lands at `index` among the visible tiles that stay. Tiles that aren't mine are left out. */
export function moveInRack(order, tiles, index, hidden = new Set()) {
  const moving = new Set(tiles.filter((id) => order.includes(id)));
  const visible = order.filter((id) => !moving.has(id) && !hidden.has(id));
  const before = visible[index];
  const rest = order.filter((id) => !moving.has(id));
  const at = before === undefined ? rest.length : rest.indexOf(before);
  const next = [...rest.slice(0, at), ...moving, ...rest.slice(at)];
  return same(next, order) ? order : next;
}
