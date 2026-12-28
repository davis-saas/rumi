// Lets tiles glide to their new places. Wrap everything that re-renders together in one <Flip>:
// it notes where each tile was before the page changes and plays the difference afterwards.

import { Component } from '../vendor/preact.js';

const still = matchMedia('(prefers-reduced-motion: reduce)');
const EASE = 'cubic-bezier(.2, .8, .3, 1)';

const tilesIn = (root) => [...(root?.querySelectorAll('[data-tile]') ?? [])];

/**
 * root      ref to the element that holds the tiles
 * origins   optional Map of tile id to a rectangle it should start from (a tile that was just dropped)
 * entrance  optional (tile element) => element that new tiles come from
 * settle    a value that changes when the window does; then tiles jump instead of gliding
 */
export class Flip extends Component {
  getSnapshotBeforeUpdate() {
    const root = this.props.root.current;
    const places = new Map(tilesIn(root).map((el) => [el.dataset.tile, el.getBoundingClientRect()]));
    const focused = root?.contains(document.activeElement) ? document.activeElement.dataset?.tile : undefined;
    return { places, focused };
  }

  componentDidMount() { this.shownAt = performance.now(); }

  componentDidUpdate(previous, _state, { places, focused }) {
    const { root, origins, entrance, settle } = this.props;
    const tiles = tilesIn(root.current);

    // A tile that changed place is a new element, so the keyboard would lose it.
    if (focused && document.activeElement?.dataset?.tile !== focused) {
      tiles.find((el) => el.dataset.tile === focused)?.focus({ preventScroll: true });
    }

    // Right after the screen appears, sizes are still being worked out.
    const settled = settle === previous.settle && performance.now() - this.shownAt > 250;
    if (settled && !still.matches && places.size + (origins?.size ?? 0) > 0) {
      const moves = tiles.map((el) => ({ el, to: el.getBoundingClientRect() }));
      for (const { el, to } of moves) {
        const from = origins?.get(el.dataset.tile) ?? places.get(el.dataset.tile);
        if (from) glide(el, from, to);
        else if (entrance) enter(el, entrance(el), to);
      }
    }
    origins?.clear();
  }

  render({ children }) { return children; }
}

function glide(el, from, to) {
  const dx = from.left - to.left;
  const dy = from.top - to.top;
  const scale = to.width ? from.width / to.width : 1;
  if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5 && Math.abs(scale - 1) < 0.02) return;
  el.animate(
    [{ transformOrigin: '0 0', transform: `translate(${dx}px, ${dy}px) scale(${scale})` }, { transformOrigin: '0 0', transform: 'none' }],
    { duration: 180, easing: EASE },
  );
}

function enter(el, source, to) {
  if (!source) return;
  const from = source.getBoundingClientRect();
  const dx = from.left + from.width / 2 - to.left - to.width / 2;
  const dy = from.top + from.height / 2 - to.top - to.height / 2;
  el.animate(
    [{ transform: `translate(${dx}px, ${dy}px) scale(.4)`, opacity: 0 }, { opacity: 1, offset: 0.3 }, { transform: 'none', opacity: 1 }],
    { duration: 320, easing: EASE },
  );
}
