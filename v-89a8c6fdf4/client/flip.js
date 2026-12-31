// Lets tiles glide to their new places. Wrap everything that re-renders together in one <Flip>:
// it notes where each tile was before the page changes and plays the difference afterwards.

import { Component } from '../vendor/preact.js';

const still = matchMedia('(prefers-reduced-motion: reduce)');
const EASE = 'cubic-bezier(.2, .8, .3, 1)';
const TRAVEL = 'cubic-bezier(.45, .05, .25, 1)';

// In ms. My own tiles follow my hand. What somebody else moves I have to see coming, one tile after the other.
const GLIDE = 180;
const ENTER = 320;
const SHIFT = 350; // sets that make room for it
const JOURNEY = 750;
const APART = 170; // from one tile to the next
const SPREAD = 700; // at most from the first to the last

const tilesIn = (root) => [...(root?.querySelectorAll('[data-tile]') ?? [])];
const setOf = (el) => el.closest('[data-set]')?.dataset.set;
const near = (a, b) => Math.abs(a.left - b.left) < 0.5 && Math.abs(a.top - b.top) < 0.5 && Math.abs(a.width - b.width) < 0.5;

/**
 * root      ref to the element that holds the tiles
 * origins   optional Map of tile id to a rectangle it should start from (a tile that was just dropped)
 * entrance  optional (tile element) => element that new tiles come from
 * settle    a value that changes when the window does; then tiles jump instead of gliding
 * calm      somebody else moves the tiles of the table
 */
export class Flip extends Component {
  #flights = new WeakMap(); // element -> { animation, to, calm }

  getSnapshotBeforeUpdate() {
    const root = this.props.root.current;
    const tiles = tilesIn(root);
    const places = new Map(tiles.map((el) => [el.dataset.tile, el.getBoundingClientRect()]));
    const sets = new Map(tiles.map((el) => [el.dataset.tile, setOf(el)]));
    const focused = root?.contains(document.activeElement) ? document.activeElement.dataset?.tile : undefined;
    return { places, sets, focused };
  }

  componentDidMount() { this.shownAt = performance.now(); }

  componentDidUpdate(previous, _state, { places, sets, focused }) {
    const { root, origins, entrance, settle, calm } = this.props;
    const tiles = tilesIn(root.current);

    // A tile that changed place is a new element, so the keyboard would lose it.
    if (focused && document.activeElement?.dataset?.tile !== focused) {
      tiles.find((el) => el.dataset.tile === focused)?.focus({ preventScroll: true });
    }

    // Right after the screen appears, sizes are still being worked out.
    const settled = settle === previous.settle && performance.now() - this.shownAt > 250;
    if (settled && !still.matches && places.size + (origins?.size ?? 0) > 0) {
      const flying = this.#hold(tiles);
      const moves = tiles.map((el) => ({ el, to: el.getBoundingClientRect() }));
      const travels = [];
      for (const { el, to } of moves) {
        const id = el.dataset.tile;
        const flight = flying.get(el);
        if (flight && near(flight.to, to)) {
          flight.goOn();
          continue;
        }
        const from = origins?.get(id) ?? places.get(id);
        const set = setOf(el);
        if (calm && set !== undefined && set !== sets.get(id)) travels.push({ el, from, to });
        else if (from) this.#fly(el, glide(from, to), to, { duration: flight?.calm ? JOURNEY : calm && set ? SHIFT : GLIDE, easing: EASE }, flight?.calm);
        else if (entrance) this.#fly(el, enter(entrance(el), to), to, { duration: ENTER, easing: EASE });
      }
      const apart = Math.min(APART, SPREAD / (travels.length - 1));
      travels.forEach(({ el, from, to }, i) => {
        const way = from ? glide(from, to) : entrance && enter(entrance(el), to);
        this.#fly(el, way, to, { duration: JOURNEY, delay: i === 0 ? 0 : i * apart, easing: TRAVEL, fill: 'backwards' }, true);
      });
    }
    origins?.clear();
  }

  /** Takes the tiles that are still on their way out of the air, to see where they belong now. */
  #hold(tiles) {
    const flying = new Map();
    for (const el of tiles) {
      const flight = this.#flights.get(el);
      if (flight?.animation.playState !== 'running') continue;
      const { animation } = flight;
      const { currentTime } = animation;
      animation.cancel();
      flying.set(el, {
        ...flight,
        goOn() {
          animation.play();
          animation.currentTime = currentTime;
        },
      });
    }
    return flying;
  }

  #fly(el, frames, to, timing, calm = false) {
    if (frames) this.#flights.set(el, { animation: el.animate(frames, timing), to, calm });
  }

  render({ children }) { return children; }
}

function glide(from, to) {
  const dx = from.left - to.left;
  const dy = from.top - to.top;
  const scale = to.width ? from.width / to.width : 1;
  if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5 && Math.abs(scale - 1) < 0.02) return null;
  return [{ transformOrigin: '0 0', transform: `translate(${dx}px, ${dy}px) scale(${scale})` }, { transformOrigin: '0 0', transform: 'none' }];
}

function enter(source, to) {
  if (!source) return null;
  const from = source.getBoundingClientRect();
  const dx = from.left + from.width / 2 - to.left - to.width / 2;
  const dy = from.top + from.height / 2 - to.top - to.height / 2;
  return [{ transform: `translate(${dx}px, ${dy}px) scale(.4)`, opacity: 0 }, { opacity: 1, offset: 0.3 }, { transform: 'none', opacity: 1 }];
}
