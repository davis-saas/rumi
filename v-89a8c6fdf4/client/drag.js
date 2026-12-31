// Picking up tiles with a finger, pen or mouse. One path for all three.
//
// The lifted tiles are copies in their own layer, moved without re-rendering, so game updates that arrive
// during a drag can't disturb it. After the first few pixels the pointer is captured by `root`, which
// stays on the page however often the tiles inside it are redrawn.

const START_AFTER = 6; // px of travel before a press becomes a drag
const FINGER_AFTER = 10; // the same for a finger, which is never quite still
const HOLD = 180; // ms on a tile of a full table before a finger moves the tile up or down, not the table
const ABOVE = 24; // px above a finger where held tiles land, less above small tiles
const EDGE = 20; // held this close to the top or bottom of a full table for a moment, the table scrolls
const EDGE_WAIT = 350; // ms, so passing by doesn't scroll
const EDGE_SPEED = 0.2; // px per ms

/**
 * begin(id)         the tiles to lift, or null to refuse
 * over(point)       called while moving; point is where the tiles would land
 * drop(point, from) let go; `from` maps tile ids to where their copies were on screen
 * cancel(from)      the drag was interrupted
 * scroller()        the element that scrolls when tiles are held at its edge
 */
export function attachDrag(root, { begin, over, drop, cancel, scroller }) {
  let press = null;
  let layer = null;
  let frame = 0;
  let edgeSince = 0;
  let lastFrame = 0;

  // Without this the browser takes a quick drag for a swipe, and ignores a tap that comes right after it.
  // It is on what the finger touched as well as on `root`: the number, joker or symbol on a lifted tile leaves the
  // page, but the touch events still go to it, and to nothing else.
  const notASwipe = (event) => { if ((layer || press?.gripped) && event.cancelable) event.preventDefault(); };

  function onDown(event) {
    if (layer || event.button !== 0) return;
    const tile = event.target.closest?.('button[data-tile]');
    if (!tile) return;
    const { target } = event;
    if (press) stop(); // a thumb that only rests on a tile doesn't keep the other hand from moving one
    const touch = event.pointerType !== 'mouse';
    // On a full table a finger may want to swipe. Resting on the tile for a moment says it is the tile that should move.
    const swipes = touch && scroller().contains(tile) && scroller().classList.contains('scrolls');
    const grip = () => {
      press.gripped = true;
      tile.classList.add('gripped');
      navigator.vibrate?.(10);
    };
    const holding = swipes ? setTimeout(grip, HOLD) : 0;
    press = {
      id: tile.dataset.tile, pointer: event.pointerId, touch, swipes, gripped: false,
      fromX: event.clientX, fromY: event.clientY, x: event.clientX, y: event.clientY, far: 0,
      letGo() {
        clearTimeout(holding);
        tile.classList.remove('gripped');
        target.removeEventListener('touchmove', notASwipe);
      },
    };
    target.addEventListener('touchmove', notASwipe, { passive: false });
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('blur', onCancel);
  }

  function onMove(event) {
    if (event.pointerId !== press.pointer) return;
    if (!press.touch && event.buttons === 0) return stop(cancel); // let go outside the window
    press.x = event.clientX;
    press.y = event.clientY;
    const dx = press.x - press.fromX;
    const dy = press.y - press.fromY;
    press.far = Math.max(press.far, Math.hypot(dx, dy));
    if (layer || press.far < (press.touch ? FINGER_AFTER : START_AFTER)) return;
    if (press.swipes && !press.gripped && Math.abs(dy) > Math.abs(dx)) return stop(); // the browser scrolls the table
    const ids = begin(press.id);
    if (!ids) return stop();
    try { root.setPointerCapture(press.pointer); } catch { /* the pointer is already gone */ }
    lift(ids);
  }

  const onUp = (event) => { if (event.pointerId === press.pointer) stop(drop); };
  const onCancel = (event) => { if (event.type === 'blur' || event.pointerId === press.pointer) stop(cancel); };
  const onKey = (event) => {
    if (event.key !== 'Escape' || !layer) return;
    event.stopPropagation();
    stop(cancel);
  };

  function lift(ids) {
    const originals = ids.map((id) => root.querySelector(`button[data-tile="${id}"]`)).filter(Boolean);
    const seen = Math.max(...originals.map((el) => el.offsetWidth));
    const wanted = press.touch ? Math.min(64, Math.max(54, seen * 1.25)) : Math.max(44, seen * 1.08);
    const width = Math.min(wanted, (innerWidth * 0.8) / ids.length);
    layer = document.createElement('div');
    layer.className = 'lifted';
    layer.style.setProperty('--tw', `${width}px`);
    layer.style.setProperty('--th', `${width * 1.32}px`);
    for (const el of originals) {
      const copy = el.cloneNode(true);
      copy.dataset.copy = el.dataset.tile;
      delete copy.dataset.tile;
      copy.removeAttribute('style');
      copy.className = `tile ${[...el.classList].filter((c) => c.startsWith('ink-')).join(' ')}`;
      copy.tabIndex = -1;
      layer.append(copy);
    }
    document.body.append(layer);
    document.documentElement.classList.add('dragging');
    document.activeElement?.blur?.();
    getSelection()?.removeAllRanges();
    follow();
  }

  /**
   * Tiles land a little above a finger, where it can be seen. This grows with the first steps, so a short slip
   * doesn't carry a tile to the row above.
   */
  const rowHeight = () => scroller().querySelector('.tile')?.offsetHeight ?? 0;
  const lead = () => Math.min(ABOVE, (rowHeight() || 60) * 0.4);
  const landing = () => ({ x: press.x, y: press.touch ? press.y - Math.min(lead(), press.far) : press.y, tip: press.y });

  /** Held tiles float above a finger and above the place where they land, or beside it where there is no room. */
  function follow() {
    const { offsetWidth: w, offsetHeight: h } = layer;
    const y = press.touch ? press.y - lead() - rowHeight() / 2 - 4 - h : press.y - h * 0.6;
    const aside = press.touch ? Math.min(w / 2 + 36, Math.max(0, 4 - y) * 2) : 0;
    const x = press.x - w / 2 + (press.x + aside + w / 2 < innerWidth ? aside : -aside);
    layer.style.transform = `translate3d(${Math.max(4, Math.min(innerWidth - w - 4, x))}px, ${Math.max(4, y)}px, 0)`;
    scrollAtEdge();
    over(landing());
    frame = requestAnimationFrame(follow);
  }

  function scrollAtEdge() {
    const area = scroller();
    const box = area.getBoundingClientRect();
    const { x, y } = landing();
    const now = performance.now();
    const passed = Math.min(50, now - lastFrame);
    lastFrame = now;
    const over = area.scrollHeight > area.clientHeight + 1 && x > box.left && x < box.right && y > box.top - EDGE && y < box.bottom;
    const way = !over ? 0 : y < box.top + EDGE ? -1 : y > box.bottom - EDGE ? 1 : 0;
    if (way === 0) edgeSince = 0;
    else if (edgeSince === 0) edgeSince = now;
    else if (now - edgeSince > EDGE_WAIT) area.scrollTop += way * passed * EDGE_SPEED;
  }

  function stop(finish) {
    cancelAnimationFrame(frame);
    const point = landing();
    const from = new Map([...(layer?.children ?? [])].map((el) => [el.dataset.copy, el.getBoundingClientRect()]));
    const pointer = press.pointer;
    const lifted = layer !== null;
    press.letGo();
    press = null;
    layer?.remove();
    layer = null;
    document.documentElement.classList.remove('dragging');
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', onCancel);
    window.removeEventListener('keydown', onKey, true);
    window.removeEventListener('blur', onCancel);
    if (!lifted) return;
    if (root.hasPointerCapture?.(pointer)) root.releasePointerCapture(pointer);
    swallowClick();
    if (finish === drop) drop(point, from);
    else finish?.(from);
  }

  root.addEventListener('pointerdown', onDown);
  root.addEventListener('touchmove', notASwipe, { passive: false });
  return () => {
    root.removeEventListener('pointerdown', onDown);
    root.removeEventListener('touchmove', notASwipe);
    if (press) stop(() => {});
  };
}

/** Letting go of a drag also fires a click, which would count as a tap. */
function swallowClick() {
  const stopIt = (event) => { event.stopPropagation(); event.preventDefault(); };
  window.addEventListener('click', stopIt, { capture: true, once: true });
  setTimeout(() => window.removeEventListener('click', stopIt, true), 60);
}
