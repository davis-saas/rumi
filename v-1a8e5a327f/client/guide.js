// How to play, in five pictures: one card at a time, for people who don't read long texts. What they show is in cards.js.

import { html, useEffect, useLayoutEffect, useRef, useState } from '../vendor/preact.js';
import { CARDS, row } from './cards.js';
import { t } from './language.js';
import { memory } from './memory.js';
import { Button, Cup, Tile } from './parts.js';

const units = (n) => `calc(${n} * var(--u))`;
const place = ([x, y]) => ({ left: units(x), top: units(y) });
/** A way that begins so far from the place where the thing lies, after so many seconds. */
const way = (from, wait) => ({ '--dx': units(from[0]), '--dy': units(from[1]), '--wait': `${wait}s` });

/** What moves is the box around it: a browser draws an <svg> that moves anew for every frame. */
const Drawing = ({ box, d, class: name, at, wide, way: style }) => html`
  <span class="drawing ${name} ${style ? 'goes' : ''}" style=${{ ...place(at), width: units(wide), ...style }}><svg viewBox=${box}><path d=${d} /></svg></span>`;
const Arrow = ({ at, class: name = '' }) => html`
  <${Drawing} class="arrow ${name}" box="0 0 24 34" d="M12 31V4M3 13l9-9 9 9" at=${at} wide=${22} />`;
const Finger = (props) => html`
  <${Drawing} ...${props} class="finger ${props.class ?? ''}" box="0 0 38 50" wide=${36}
    d="M12 6a5 5 0 0 1 10 0v15l9 2.5a6 6 0 0 1 4.5 7l-2 10a9 9 0 0 1-9 7.5h-7a9 9 0 0 1-7.5-4L2.5 33a4 4 0 0 1 6-5l3.5 3z" />`;
const Word = ({ at, class: name = '', children }) => html`<span class="word ${name}" style=${place(at)}>${children}</span>`;

/** What only one card has, beside its tiles. */
const EXTRAS = {
  goal: () => html`
    <${Arrow} at=${[96, 108]} />
    <span class="winner" style=${place([222, 142])}><${Cup} player=${{ name: memory.name() || t.common.you, cup: 'coral' }} /></span>
    <${Drawing} class="crown" box="0 0 40 28" d="M5 26L2 6l10 8 8-13 8 13 10-8-3 20z" at=${[234, 118]} wide=${52} way=${way([0, -18], 1.5)} />`,
  sets: () => html`
    <${Word} at=${[160, 92]}>${t.guide.sameNumber}<//>
    <${Word} at=${[160, 212]}>${t.guide.inARow}<//>`,
  turn: () => html`
    <${Arrow} at=${[62, 73]} />
    <span class="press end" style=${place([10, 184])}>${t.play.main.end}</span>
    <${Finger} at=${[102, 45]} class="drags" way=${way([0, 106], 0)} />
    <${Arrow} at=${[279, 73]} class="down" />
    <span class="press" style=${place([184, 184])}>${t.play.main.draw}</span>
    <${Tile} id="o9-0" class="fresh goes" style=${{ ...place([270, 120]), ...way([0, -100], 5.4) }} />
    <${Finger} at=${[254, 203]} class="draws" way=${way([0, 16], 4.2)} />
    <${Word} at=${[160, 48]} class="or">${t.guide.or}<//>`,
  first: () => html`
    <${Word} at=${[73, 62]} class="sum">+<//><${Word} at=${[143, 62]} class="sum">+<//><${Word} at=${[258, 62]} class="sum total">= 30<//>
    <${Arrow} at=${[97, 114]} />`,
  table: () => html`
    <${Word} at=${[89, 82]} class="same">${t.guide.jokerIs5}<//>
    <${Arrow} at=${[31, 122]} />
    <${Arrow} at=${[172, 28]} class="down" />`,
};

function Picture({ card }) {
  const { name, halves, tile, edge, sets, rack = [], slots = [] } = card;
  let wait = 0; // one tile after the other
  let second = ''; // and one set after the other
  return html`
    <div class="picture ${halves ? 'halves' : ''}"><div class="board" style=${{ '--tw': units(tile), '--th': units(tile * 1.34) }}>
      ${edge && html`<span class="tray" style=${{ top: units(edge) }} />`}
      ${slots.map((at) => html`<span class="place" style=${place(at)} />`)}
      ${[...sets, ...rack].map(({ tiles, at: [x, y], mine = '', from = [], gap = 3 }) => {
        if (wait > 0) [wait, second] = [0, 'second'];
        return row(tiles).map((id, i) => html`
          <${Tile} id="${id}-0" class="${row(mine).includes(id) ? 'placed' : ''} ${from[i] ? `goes ${second}` : ''}"
            style=${{ ...place([x + i * (tile + gap), y]), ...(from[i] && way(from[i], (wait += 0.3) - 0.3)) }} />`);
      })}
      <${EXTRAS[name]} />
      ${halves && html`<span class="shade" /><span class="shade right" /><span class="divider" />`}
    </div></div>`;
}

const SWIPE = 40; // so far sideways is meant to turn the card

export function Cards({ close, openSheet }) {
  const [at, setAt] = useState(0);
  const [pull, setPull] = useState(0); // how far a finger has moved the cards
  const finger = useRef(null);
  const next = useRef(null);
  const last = at === CARDS.length - 1;
  const turn = (step) => setAt((now) => Math.min(CARDS.length - 1, Math.max(0, now + step)));

  useEffect(() => memory.saveGuideSeen(), []);
  useEffect(() => {
    const pressed = ({ key, altKey, ctrlKey, metaKey }) => { // with Alt or Cmd the browser goes back
      if (!altKey && !ctrlKey && !metaKey) turn({ ArrowRight: 1, ArrowLeft: -1 }[key] ?? 0);
    };
    window.addEventListener('keydown', pressed);
    return () => window.removeEventListener('keydown', pressed);
  }, []);
  // On the first card there is no Back, and the focus can't stay on it.
  useLayoutEffect(() => { if (at === 0 && document.activeElement?.matches('.turns .back')) next.current.focus(); }, [at]);

  const letGo = (event) => {
    if (finger.current === null) return;
    if (event.type === 'pointerup' && Math.abs(pull) > SWIPE) turn(pull < 0 ? 1 : -1);
    finger.current = null;
    setPull(0);
  };
  const words = t.guide.cards;
  return html`
    <div class="cards" onPointerDown=${(e) => { if (e.isPrimary && e.pointerType !== 'mouse') finger.current = e.clientX; }}
      onPointerMove=${(e) => { if (e.isPrimary && finger.current !== null) setPull(e.clientX - finger.current); }}
      onPointerUp=${letGo} onPointerCancel=${letGo}>
      <div class="strip ${pull ? 'pulled' : ''}" aria-hidden="true" style=${{ '--at': at, '--pull': `${pull}px` }}>
        ${CARDS.map((card, i) => html`
          <section class="card ${i === at ? 'now' : ''}">
            <${Picture} card=${card} />
            <div class="card-words"><h3>${words[card.name].title}</h3><p>${words[card.name].line}</p></div>
          </section>`)}
      </div>
      <p class="spoken" id="card-spoken" role="status">${t.guide.spoken({ card: at + 1, cards: CARDS.length, ...words[CARDS[at].name] })}</p>
    </div>
    <div class="turns">
      <div class="where">
        <span class="dots" aria-hidden="true">${CARDS.map((_, i) => html`<i class=${i === at ? 'now' : ''} />`)}</span>
        <button type="button" class="quiet" onClick=${() => openSheet({ name: 'help' })}>${t.guide.allTheRules}</button>
      </div>
      <div class="pair">
        <${Button} class="back ${at === 0 ? 'none' : ''}" onClick=${() => turn(-1)}>${t.guide.back}<//>
        <button ref=${next} type="button" class="button gold next" autofocus aria-describedby="card-spoken"
          onClick=${() => (last ? close() : turn(1))}><span>${last ? t.guide.gotIt : t.guide.next}</span></button>
      </div>
    </div>`;
}

const SAME_PLACE = 24; // px
const TAPS_ON = 700; // ms

/**
 * A finger that taps on in one place, while the guide or the long text comes or goes under it, still means what was there
 * before. Without this a second tap on "Got it" would deal the tiles or end the turn. And a key that is held down presses
 * only once.
 */
export function useTapsOn() {
  useEffect(() => {
    let last = {};
    const stop = (event) => { event.preventDefault(); event.stopPropagation(); };
    const tapped = (event) => {
      if (event.detail === 0) return; // a key
      const tap = { at: event.timeStamp, x: event.clientX, y: event.clientY, reading: document.querySelector('.guide, .rules') };
      const again = tap.at - last.at < TAPS_ON && Math.hypot(tap.x - last.x, tap.y - last.y) < SAME_PLACE;
      if (again && tap.reading !== last.reading) stop(event);
      else last = tap;
    };
    const pressed = (event) => { if (event.repeat && event.key === 'Enter' && event.target.closest('button')) stop(event); };
    window.addEventListener('click', tapped, true);
    window.addEventListener('keydown', pressed, true);
    return () => {
      window.removeEventListener('click', tapped, true);
      window.removeEventListener('keydown', pressed, true);
    };
  }, []);
}
