// The sets on the table.

import { html, useEffect, useRef, useState } from '../vendor/preact.js';
import { analyzeSet, parseTile } from '../shared/rules.js';
import { changes } from './changes.js';
import { t } from './language.js';
import { noteWidth, places, scrollFor, setTile, tileHeight } from './layout.js';
import { Icon, Tile, TileButton } from './parts.js';
import { sameSets, unfinishedNote } from './turn.js';
import { players } from './words.js';

export const still = matchMedia('(prefers-reduced-motion: reduce)');

const READING = 10000; // ms after a touch in which someone who watches may be reading another part of the table

/** The set that was given tiles last, going from one version of the table to the next. */
function lastFilled(before, after) {
  const home = new Map(before.flatMap((set) => set.tiles.map((id) => [id, set.id])));
  const filled = after.filter((set) => set.tiles.some((id) => home.get(id) !== set.id));
  // The other half of a run that was cut also has a new id, but nothing was laid there.
  const isHalf = ({ tiles: [first, ...rest] }) => home.has(first) && rest.every((id) => home.get(id) === home.get(first));
  return filled.findLast((set) => !isHalf(set)) ?? filled.at(-1);
}

/** Where the sets end. The scroller's own scrollHeight also counts tiles that are still flying in from the rack. */
export function endOfSets(scroller) {
  const sets = scroller.querySelector('.sets');
  return sets.offsetTop + sets.offsetHeight;
}

/**
 * A full table scrolls. This brings the set that just got tiles into view, or a new one would land out of sight.
 * `watching`: someone else moves the tiles. Then the table stays where I have just scrolled it to.
 */
export function useFollow(scroller, sets, edges, watching = true) {
  const shown = useRef(sets);
  const touched = useRef(-Infinity);
  useEffect(() => {
    if (!watching) return undefined;
    touched.current = -Infinity;
    const note = () => { touched.current = performance.now(); };
    const cloth = scroller.current.parentElement; // with the round button
    for (const kind of ['pointerdown', 'wheel']) cloth.addEventListener(kind, note, { passive: true });
    return () => { for (const kind of ['pointerdown', 'wheel']) cloth.removeEventListener(kind, note); };
  }, [watching]);
  useEffect(() => {
    const set = lastFilled(shown.current, sets);
    shown.current = sets;
    const area = scroller.current;
    const el = set && area.querySelector(`[data-set="${set.id}"]`);
    if (!el || endOfSets(area) <= area.clientHeight) return;
    if (watching && performance.now() - touched.current < READING) return;
    const place = { top: el.offsetTop, bottom: el.offsetTop + el.offsetHeight };
    const top = scrollFor(place, { scrollTop: area.scrollTop, height: area.clientHeight }, edges);
    if (top !== null) area.scrollTo({ top, behavior: still.matches ? 'auto' : 'smooth' });
  }, [sets]);
}

/** On a very full table there is little cloth left to swipe, so a button scrolls it too. */
export function MoreTable({ scroller, sets }) {
  const [atEnd, setAtEnd] = useState(false);
  useEffect(() => {
    const area = scroller.current;
    const look = () => setAtEnd(area.scrollTop + area.clientHeight >= endOfSets(area) - 12);
    look();
    area.addEventListener('scroll', look, { passive: true });
    const observer = new ResizeObserver(look);
    observer.observe(area);
    observer.observe(area.querySelector('.sets'));
    return () => {
      area.removeEventListener('scroll', look);
      observer.disconnect();
    };
  }, [sets]);
  const go = (event) => {
    event.stopPropagation();
    const area = scroller.current;
    area.scrollTo({ top: atEnd ? 0 : area.scrollTop + area.clientHeight * 0.7, behavior: still.matches ? 'auto' : 'smooth' });
  };
  return html`<button type="button" class="more ${atEnd ? 'up' : ''}" aria-label=${atEnd ? t.play.toTop : t.play.more} onClick=${go}><${Icon} name="back" /></button>`;
}

/**
 * The ring in a friend's colour around the tiles they have put down, or taken to another set: live, and after their turn
 * until the next player changes something. When my turn comes, everything the others did since my last one has its ring.
 * `turns` is from turnsSince(). Returns ring(id) for <TableSets>.
 */
export function friendRing(state, turns) {
  const { board, draft, turn, you } = state;
  const mine = turn.playerId === you; // then my own draft may still be on its way
  const changing = !mine && draft !== null && !sameSets(draft, board);
  const shown = changing ? [{ by: turn.playerId, ...changes(board, draft) }] : mine ? turns : turns.filter(({ n }) => n === turn.n - 1);
  const rings = new Map();
  for (const kind of ['moved', 'laid']) { // a tile that is new and was moved on is new
    for (const { by, [kind]: tiles } of shown) {
      const friend = players.get(state, by);
      if (friend) for (const id of tiles) rings.set(id, `theirs ${kind} cup-${friend.cup}`);
    }
  }
  return (id) => rings.get(id) ?? '';
}

function setLabel(tiles, fits) {
  const label = t.play[analyzeSet(tiles)?.kind ?? 'unfinished'](tiles.map(parseTile)); // 'run' or 'group'
  return fits ? `${label}. ${t.play.fits}` : label;
}

/**
 * ring(id)  extra class for a tile, e.g. to mark the ones laid this turn
 * noteFor   the words under a set that isn't right yet, or null
 * hands     when the table can be worked on: { held, target, fits, selected, cursor, open(setId), onTile, onSet }
 */
export function TableSets({ sets, layout, width, ring = () => '', noteFor = (set) => unfinishedNote(set.tiles), hands = null }) {
  return html`
    <div class="sets" style=${{ '--tw': `${layout.tile}px`, '--th': `${tileHeight(layout.tile)}px`, '--gx': `${layout.gapX}px`, '--gy': `${layout.gapY}px` }}>
      ${sets.map((set) => html`<${OneSet} key=${set.id} set=${set} tile=${setTile(set.tiles.length, layout.tile, width)} common=${layout.tile} ring=${ring} note=${noteFor(set)} hands=${hands} />`)}
    </div>`;
}

function OneSet({ set, tile, common, ring, note, hands }) {
  const target = hands?.target?.kind === 'set' && hands.target.id === set.id ? hands.target : null;
  const fits = hands?.fits.has(set.id);
  const open = hands?.open(set.id);
  const empty = places(set.tiles.length) - set.tiles.length;
  const opening = target && target.before + target.after > 0;
  const shift = (i) => (opening ? { translate: `${i < target.at ? -target.before : target.after}px 0` } : undefined);

  const style = {
    ...(tile === common ? {} : { '--tw': `${tile}px`, '--th': `${tileHeight(tile)}px` }),
    ...(opening ? { '--before': `${target.before}px`, '--after': `${target.after}px` } : {}),
  };
  const classes = ['set', note && 'unfinished', fits && 'fits', target && 'target', target && !fits && 'loose', opening && 'opening', hands && !open && 'shut'];

  return html`
    <div class=${classes.filter(Boolean).join(' ')} data-set=${set.id} role="group" aria-label=${setLabel(set.tiles, fits)} style=${style}
      onClick=${hands ? (e) => { if (!e.target.closest('[data-tile]')) { e.stopPropagation(); hands.onSet(set.id); } } : undefined}>
      <div class="set-tiles">
        ${set.tiles.map((id, i) => (hands
          ? html`<${TileButton} key=${id} id=${id} style=${shift(i)}
              class="${ring(id)} ${hands.held.has(id) ? 'held' : ''} ${hands.selected.has(id) ? 'selected' : ''}"
              aria-pressed=${hands.selected.has(id) ? 'true' : 'false'} tabindex=${hands.cursor === id ? 0 : -1}
              onClick=${(e) => { e.stopPropagation(); hands.onTile(id, e); }} />`
          : html`<${Tile} key=${id} id=${id} class=${ring(id)} data-tile=${id} />`))}
        ${Array.from({ length: empty }, (_, i) => html`<span class="place ${target && target.at === set.tiles.length && i === 0 ? 'wanted' : ''}" />`)}
        ${opening && html`<span class="gap" style=${{
          left: `${target.at * (tile + 2) - target.before}px`,
          width: `${target.before + target.after - 2}px`,
        }} />`}
      </div>
      ${note && html`<span class="set-note" style=${{ width: `${noteWidth(note)}px` }}>${note}</span>`}
    </div>`;
}
