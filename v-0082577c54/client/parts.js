// Small drawings and controls used on every screen.

import { html, useEffect, useLayoutEffect, useRef, useState } from '../vendor/preact.js';
import qrcode from '../vendor/qrcode.js';
import { parseTile } from '../shared/rules.js';
import { copyText } from './device.js';
import { t } from './language.js';
import { laidWords, lineWords, tileName } from './words.js';

const PIP = {
  r: 'M5 1a4 4 0 1 0 0 8a4 4 0 1 0 0-8z',
  b: 'M5 .8L9.6 9.2H.4z',
  k: 'M1.2 1.2h7.6v7.6H1.2z',
  o: 'M5 .2L9.8 5 5 9.8.2 5z',
};
const CUP = { coral: '#EF6A4E', sky: '#6CC0EE', butter: '#F4D35E', bone: '#F1EFE6', mint: '#8FD6A8', lilac: '#C3A6EA' };
export const cupColor = (cup) => CUP[cup] ?? CUP.bone;

const Pip = ({ color }) => html`<svg class="pip" viewBox="0 0 10 10" aria-hidden="true"><path d=${PIP[color]} /></svg>`;

/** A fool in a cap of the tile colours. */
const JokerFace = () => html`
  <svg class="joker" viewBox="0 0 24 24" aria-hidden="true">
    <path class="ink-r" d="M12 13H5.2C5.3 9.7 4.5 8.3 2.2 8 2.4 4 5.4 2.1 8.2 3.1 10.7 4 12 7.3 12 13z" />
    <path class="ink-b" d="M12 13h6.8c-.1-3.3.7-4.7 3-5-.2-4-3.2-5.9-6-4.9C13.3 4 12 7.3 12 13z" />
    <path class="ink-o" d="M8 13c.3-4.6 1.9-8.2 4-11.5 2.1 3.3 3.7 6.9 4 11.5z" />
    <path class="ink-k" d="M2.5 7.2a1.8 1.8 0 1 0 0 3.6a1.8 1.8 0 1 0 0-3.6zM21.5 7.2a1.8 1.8 0 1 0 0 3.6a1.8 1.8 0 1 0 0-3.6zM12 .1a1.8 1.8 0 1 0 0 3.6a1.8 1.8 0 1 0 0-3.6z" />
    <path class="line" d="M5.4 13.6h13.2v2.2a6.6 6.6 0 0 1-13.2 0z" />
    <path class="ink-k" d="M9.5 15.2a1.1 1.1 0 1 0 0 2.2a1.1 1.1 0 1 0 0-2.2zM14.5 15.2a1.1 1.1 0 1 0 0 2.2a1.1 1.1 0 1 0 0-2.2z" />
    <path class="line smile" d="M9.5 18.9c1.5 1.2 3.5 1.2 5 0" />
  </svg>`;

function face(id) {
  const tile = parseTile(id);
  return tile.joker ? html`<${JokerFace} />` : html`<span class="num">${tile.num}</span><${Pip} color=${tile.color} />`;
}

const inkOf = (id) => (id[0] === 'J' ? '' : `ink-${id[0]}`);

/** A tile to look at. */
export const Tile = ({ id, class: extra = '', ...rest }) => html`
  <span class="tile ${inkOf(id)} ${extra}" role="img" aria-label=${tileName(id)} ...${rest}>${face(id)}</span>`;

/** A tile to pick up or tap. */
export const TileButton = ({ id, label, class: extra = '', ...rest }) => html`
  <button type="button" class="tile ${inkOf(id)} ${extra}" data-tile=${id} aria-label=${label ?? tileName(id)} ...${rest}>${face(id)}</button>`;

/** Letters on tiles: the name of the game and table codes. */
export const Letters = ({ text, class: extra = '' }) => html`
  <span class="letters ${extra}" role="img" aria-label=${text.split('').join(' ')}>
    ${text.split('').map((letter, i) => html`
      <span class="tile ink-${'rbko'[i % 4]}"><span class="num">${letter}</span><${Pip} color=${'rbko'[i % 4]} /></span>`)}
  </span>`;

/** The first letter of a name. An emoji can be made of several characters, and half of one is another emoji. */
function firstLetter(name) {
  if (!Intl.Segmenter) return [...name][0] ?? '';
  const [first] = new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(name);
  return first?.segment ?? '';
}

/** A friend, seen from above. `left` (0 to 1) draws the time ring. */
export function Cup({ player, left = null, class: extra = '' }) {
  const color = cupColor(player.cup);
  const ring = 2 * Math.PI * 28;
  // The second Alexandra is "Alexandra 2". Where her name is cut, only the cup can say so.
  const initial = `${firstLetter(player.name).toUpperCase() || '?'}${/ (\d)$/.exec(player.name)?.[1] ?? ''}`;
  return html`
    <svg class="cup ${extra}" viewBox="0 0 60 60" aria-hidden="true">
      ${left !== null && html`
        <circle cx="30" cy="30" r="28" class="ring-track" />
        <circle cx="30" cy="30" r="28" class="ring" stroke-dasharray="${(ring * left).toFixed(1)} 200" transform="rotate(-90 30 30)" />`}
      <rect x="44" y="25.5" width="13" height="9" rx="4.5" fill=${color} transform="rotate(38 30 30)" />
      <circle cx="30" cy="30" r="21" fill=${color} />
      <circle cx="30" cy="30" r="16" fill="#6B3413" />
      <text x="30" y="36" text-anchor="middle" class="initial">${initial}</text>
    </svg>`;
}

export const FreeSeat = () => html`
  <svg class="cup" viewBox="0 0 60 60" aria-hidden="true"><circle cx="30" cy="30" r="20" class="free" /></svg>`;

const ICON = {
  undo: 'M9 7H4V2M4.5 7a8 8 0 1 1-1.2 6',
  sort: 'M4 6h12M4 11h8M4 16h4',
  share: 'M10 13V3M6 6l4-4 4 4M4 10v7h12v-7',
  copy: 'M7 7h10v10H7zM4 13H3V3h10v1',
  back: 'M12 4l-6 6 6 6',
  check: 'M4 10.5l4 4 8-9',
  close: 'M5 5l10 10M15 5L5 15',
  menu: 'M3 5.5h14M3 10h14M3 14.5h14',
  eye: 'M1.5 10S4.5 4.5 10 4.5 18.5 10 18.5 10 15.5 15.5 10 15.5 1.5 10 1.5 10zM12.5 10a2.5 2.5 0 1 1-5 0a2.5 2.5 0 0 1 5 0',
  sound: 'M3 8v4h3l4 3.5v-11L6 8zM13 7.5a3.5 3.5 0 0 1 0 5M15 5a7 7 0 0 1 0 10',
  mute: 'M3 8v4h3l4 3.5v-11L6 8zM13.5 8l4 4M17.5 8l-4 4',
  settings: 'M8.4 4.1L8.6 1.8L11.4 1.8L11.6 4.1L13.1 4.7L14.8 3.2L16.8 5.2L15.3 6.9L15.9 8.4L18.2 8.6L18.2 11.4L15.9 11.6L15.3 13.1L16.8 14.8L14.8 16.8L13.1 15.3L11.6 15.9L11.4 18.2L8.6 18.2L8.4 15.9L6.9 15.3L5.2 16.8L3.2 14.8L4.7 13.1L4.1 11.6L1.8 11.4L1.8 8.6L4.1 8.4L4.7 6.9L3.2 5.2L5.2 3.2L6.9 4.7zM12.5 10a2.5 2.5 0 1 1-5 0a2.5 2.5 0 0 1 5 0',
  help: 'M7.5 7.5a2.5 2.5 0 1 1 3.700 2.200c-.8.4-1.200 1-1.200 1.800M10 14.5v.01M18 10a8 8 0 1 1-16 0a8 8 0 0 1 16 0',
  door: 'M8 3H4v14h4M12 6l4 4-4 4M16 10H8',
};
export const Icon = ({ name }) => html`<svg class="icon" viewBox="0 0 20 20" aria-hidden="true"><path d=${ICON[name]} /></svg>`;

/** A text from client/text/ in which *words between stars* stand out. */
export const Rich = ({ text, class: extra }) => text.split('*').map((part, i) => (i % 2 ? html`<strong class=${extra}>${part}</strong>` : part));

/** kind: 'gold' for the one main action, 'soft' for the rest. */
export const Button = ({ kind = 'soft', icon, class: extra = '', children, ...rest }) => html`
  <button type="button" class="button ${kind} ${extra}" ...${rest}>
    ${icon && html`<${Icon} name=${icon} />`}
    ${children !== undefined && html`<span>${children}</span>`}
  </button>`;

/** Opens the guide, in the corner of the pages where people wait. */
export const HowTo = ({ openSheet }) => html`<${Button} icon="help" class="how-to" onClick=${() => openSheet({ name: 'guide' })}>${t.common.howToPlay}<//>`;

/** A button that briefly says it worked. `action` resolves to a key of `says`, the words to show, or to anything else for none. */
export function TellingButton({ action, says, children, ...rest }) {
  const [told, setTold] = useState(null);
  useEffect(() => {
    if (!told) return undefined;
    const timer = setTimeout(() => setTold(null), 1800);
    return () => clearTimeout(timer);
  }, [told]);
  const words = says[told];
  return html`
    <${Button} ...${rest} icon=${words ? 'check' : rest.icon} onClick=${async () => setTold(await action())}>
      <span aria-live="polite">${words ?? children}</span>
    <//>`;
}

export const CopyButton = ({ text, done, children, ...rest }) => html`
  <${TellingButton} icon="copy" ...${rest} says=${{ done, failed: t.invite.copyFailed }} action=${async () => ((await copyText(text)) ? 'done' : 'failed')}>${children}<//>`;

/** Sets the join link as a square to scan. */
export function QrCode({ text }) {
  const code = qrcode(0, 'M');
  code.addData(text);
  code.make();
  const size = code.getModuleCount();
  let path = '';
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (code.isDark(y, x)) path += `M${x} ${y}h1v1h-1z`;
  return html`
    <svg class="qr" role="img" aria-label=${t.invite.qrLabel} viewBox="-3 -3 ${size + 6} ${size + 6}" shape-rendering="crispEdges">
      <path d=${path} />
    </svg>`;
}

/** Up to one short message at a time; when several wait, news gets a little less time. None is lost while nobody looks. */
export function Notices({ game }) {
  const { notices, state, level, turn } = game.view;
  const listening = useSettled(true, 100); // words that come together with the place for them are not read out
  const current = listening && notices[0];
  // Bots think for 2.5 s at least. What the last one did is gone by then, so that one can read what this one does.
  const quick = level && !turn ? 2200 : notices.length > 1 ? 1100 : 2800;
  const time = current?.tone === 'no' ? 2800 : quick;
  useEffect(() => {
    if (!current) return undefined;
    let timer = null;
    const show = () => {
      clearTimeout(timer);
      if (!document.hidden) timer = setTimeout(() => game.dropNotice(current.id), time);
    };
    show();
    document.addEventListener('visibilitychange', show);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', show);
    };
  }, [current?.id, time]);
  return html`
    <p class="offscreen" aria-live="polite">${laidWords(state)}</p>
    <div class="notices" role="status">
      ${current && html`<span key=${current.id} class="notice ${current.tone}">${current.words()}</span>`}
    </div>`;
}

export function useSize(ref) {
  const [size, setSize] = useState({ width: 0, height: 0 });
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return undefined;
    const measure = () => setSize((old) => {
      const { clientWidth, clientHeight: height } = node;
      // On many phones the page is some pixels and a bit wide. What fits clientWidth, which is rounded, may not fit there.
      const width = Math.min(clientWidth, Math.floor(node.getBoundingClientRect().width));
      return old.width === width && old.height === height ? old : { width, height };
    });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  return size;
}

export function useMedia(query) {
  const list = useRef(null);
  list.current ??= matchMedia(query);
  const [matches, setMatches] = useState(list.current.matches);
  useEffect(() => {
    const update = () => setMatches(list.current.matches);
    update();
    list.current.addEventListener('change', update);
    return () => list.current.removeEventListener('change', update);
  }, []);
  return matches;
}

/** False for a while after `value` changes, and at the start. */
export function useSettled(value, wait) {
  const [known, setKnown] = useState(null);
  useEffect(() => {
    const timer = setTimeout(() => setKnown(value), wait);
    return () => clearTimeout(timer);
  }, [value]);
  return known === value;
}

/** For the title of a screen: it gets the focus, so that a new screen is read out and Tab starts there. */
export function useTitle() {
  const title = useRef(null);
  useEffect(() => { if (!document.querySelector('dialog[open]')) title.current.focus({ preventScroll: true }); }, []);
  return title;
}

const A_WHILE = 60000;

/** The line is lost, see lineWords(). On every screen, and over an open sheet too. */
export function LineDown({ game }) {
  const { offline, hosting, line } = game.view;
  const [long, setLong] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setLong(true), A_WHILE);
    return () => clearTimeout(timer);
  }, []);
  return html`
    <div class="line-down" role="alert">
      <span>${lineWords(game.view, long)}</span>
      ${!offline && !(hosting && line === 'up') && html`<button type="button" onClick=${game.retry}>${t.line.tryNow}</button>`}
    </div>`;
}

/** Room for the wide layout with everything side by side. */
export const useWide = () => useMedia('(min-width: 1000px) and (min-height: 600px)');

/**
 * Time left in the turn: { left: 0..1, text, low }, or null when there is no clock. It stands still while the host of
 * the table is gone, because then no time passes there either.
 */
export function useClock(turn, { offset, waitingForHost }) {
  const [, tick] = useState(0);
  const stoppedAt = useRef(null);
  stoppedAt.current = waitingForHost ? stoppedAt.current ?? Date.now() : null;
  const ends = turn?.endsAt ?? null;
  useEffect(() => {
    if (ends === null) return undefined;
    const timer = setInterval(() => tick((n) => n + 1), 250);
    return () => clearInterval(timer);
  }, [ends]);
  if (ends === null) return null;
  const seconds = Math.max(0, (ends - ((stoppedAt.current ?? Date.now()) + offset)) / 1000);
  const whole = Math.ceil(seconds);
  return {
    left: Math.min(1, seconds / (turn.seconds || Math.max(20, seconds))),
    text: `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`,
    low: seconds <= 10,
  };
}
