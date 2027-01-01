// Picks the screen for the situation.

import { html, useEffect, useLayoutEffect, useRef, useState } from '../vendor/preact.js';
import { requestLock, stayAwake, unlockSound } from './device.js';
import { useTapsOn } from './guide.js';
import { Home } from './home.js';
import { language, t } from './language.js';
import { Lobby } from './lobby.js';
import { memory } from './memory.js';
import { Over } from './over.js';
import { Button, Letters, LineDown, Notices } from './parts.js';
import { codeInAddress, online, startAddress } from './place.js';
import { Play } from './play.js';
import { Sheets } from './sheets.js';
import { Watch } from './watch.js';
import { closedWords, leavingWords, lineWords, players, returningWords, searchingWords } from './words.js';

const CLOTH_EDGE = { green: '#0F4037', beet: '#5C1B30', blue: '#1A2F5E', tan: '#67380D' };

export function App({ game }) {
  const [, redraw] = useState(0);
  useLayoutEffect(() => game.subscribe(() => redraw((n) => n + 1)), []); // before anything can arrive
  const [sheet, openSheet] = useState(null);

  const { place, state, turn, searching, hosting, outdated, level } = game.view;
  const playing = place === 'seated' && state.phase === 'playing';
  const cloth = (place === 'seated' && state.settings.cloth) || 'green';

  useEffect(() => {
    document.documentElement.dataset.cloth = cloth;
    document.querySelector('meta[name="theme-color"]').content = CLOTH_EDGE[cloth];
  }, [cloth]);

  useLayoutEffect(() => { document.documentElement.lang = language; }, [language]);

  useEffect(() => {
    if (place !== 'seated') document.title = 'Rumi';
    else if (state.phase === 'roundOver') document.title = t.tab.gameOver;
    else document.title = turn ? t.tab.yourTurn : level ? 'Rumi' : t.tab.table(state.code);
  }, [language, place, Boolean(turn), state?.phase, state?.code, level]);

  useEffect(() => stayAwake(place === 'seated'), [place]);
  const reading = ['guide', 'help', 'settings'].includes(sheet?.name);
  useLayoutEffect(() => {
    if (place !== 'returning') guardBack(playing || reading ? () => openSheet((open) => (open || !playing ? null : { name: 'leave' })) : null);
  }, [playing, reading, place]);

  useEffect(() => {
    const touched = () => { unlockSound(); requestLock(); };
    for (const kind of ['pointerup', 'click', 'keydown']) window.addEventListener(kind, touched);
    return () => { for (const kind of ['pointerup', 'click', 'keydown']) window.removeEventListener(kind, touched); };
  }, []);

  useEffect(() => { if (place !== 'seated') openSheet(null); }, [place]);

  useTapsOn();

  // For somebody new the guide opens by itself, once, while they wait. Never over a game they play in, nor over its result.
  const waiting = place === 'seated' && ([Lobby, Watch].includes(screenFor(state))
    || (state.phase === 'roundOver' && !state.result.order.includes(state.you)));
  useEffect(() => { if (waiting && !memory.guideSeen()) openSheet((open) => open ?? { name: 'guide' }); }, [waiting]);

  // Online a second link opened in this tab only changes what is behind the #. It counts as opening that link.
  useEffect(() => {
    if (!online) return undefined;
    const moved = ({ newURL }) => {
      const ownStep = newURL !== location.href; // guardBack() has put the address right since
      if (!ownStep && codeInAddress(location) !== game.view.code) location.reload();
    };
    window.addEventListener('hashchange', moved);
    return () => window.removeEventListener('hashchange', moved);
  }, []);

  if (outdated === 'me' && !hosting) return html`<${Outdated} />`;
  if (searching && place !== 'seated') return html`<${Searching} game=${game} />`;
  if (place === 'returning') return html`<${Returning} game=${game} />`;
  if (place === 'leaving') return html`<${Leaving} game=${game} />`;
  if (place === 'closed') return html`<${Closed} game=${game} />`;
  if (place === 'replaced') return html`<${Replaced} game=${game} />`;

  // The sheet comes first: Preact would move it when the screen changes, and a dialog that moves is no longer modal.
  // Its box is always there, or Preact would move the screen when a sheet closes, and the table would scroll to the top.
  const sheets = html`<div class="sheets"><${Sheets} game=${game} sheet=${sheet} openSheet=${openSheet} /></div>`;
  if (place !== 'seated') return html`${sheets}<${Home} game=${game} openSheet=${openSheet} />`;

  const Screen = screenFor(state);
  return html`
    ${sheets}
    <${Screen} game=${game} openSheet=${openSheet} />
    ${(Screen === Lobby || Screen === Over) && html`<${Notices} game=${game} />`}
    ${lineWords(game.view)
      ? html`<${LineDown} game=${game} />`
      : outdated === 'me' && Screen !== Lobby && html`<${NewVersion} playing=${playing} />`}`;
}

const GUARD = 'playing';
let asks = null; // what Back does during a game or over one of those sheets
let stepping = false; // our own step back is under way: the browser takes a moment for it
let address = ''; // of this page when that step began

const guard = () => { if (history.state !== GUARD) history.pushState(GUARD, ''); };

/**
 * In a game the phone's Back asks first, because a swipe in from the edge of the screen is easily made with a tile. And
 * it closes the guide, whose cards are swiped too, and the settings of the start page, or what was typed there would be gone.
 * An extra page in the browser's history takes the step back. With null for `ask` that page goes away again, also one
 * that was left behind when the page was loaded again while a game ended.
 */
function guardBack(ask) {
  asks = ask;
  if (stepping) return;
  if (asks) return guard();
  if (history.state !== GUARD) return;
  stepping = true;
  address = location.href;
  history.back();
}

window.addEventListener('popstate', () => {
  if (stepping) {
    stepping = false;
    history.replaceState(null, '', address);
    if (asks) guard();
  } else if (asks) {
    guard();
    asks();
  }
});

function screenFor(state) {
  if (state.phase === 'lobby') return Lobby;
  if (state.phase === 'roundOver') return Over;
  return players.me(state).inRound ? Play : Watch;
}

const Notice = ({ title, children, actions }) => html`
  <main class="page plain">
    <div class="plain-card">
      <${Letters} text="RUMI" class="wordmark small" />
      <h1>${title}</h1>
      <p>${children}</p>
      <div class="stack">${actions}</div>
    </div>
  </main>`;

/** To the host, when a friend has a newer page. Loading this one again stops the game for a moment. The lobby says it itself. */
function NewVersion({ playing }) {
  const [seen, setSeen] = useState(false);
  if (playing && seen) return null;
  return html`
    <div class="line-down" role="status">
      <span>${playing ? t.version.newLater : t.version.newNow}</span>
      ${playing
        ? html`<button type="button" onClick=${() => setSeen(true)}>${t.version.ok}</button>`
        : html`<button type="button" onClick=${() => location.reload()}>${t.version.load}</button>`}
    </div>`;
}

const Outdated = () => html`
  <${Notice} title=${t.version.old}
    actions=${html`<${Button} kind="gold" onClick=${() => location.reload()}>${t.version.loadAgain}<//>`}>
    ${t.version.oldLine}
  <//>`;

const JUST_CAME = 600; // ms. The second tap of two on "Join" lands on this page

function Searching({ game }) {
  const since = useRef(performance.now());
  const { title, line } = searchingWords(game.view);
  const toStart = (event) => { if (event.detail === 0 || performance.now() - since.current > JUST_CAME) game.goHome(); };
  return html`
    <${Notice} title=${title} actions=${html`<${Button} onClick=${toStart}>${t.common.toStart}<//>`}>
      <span role="status">${line}</span>
    <//>`;
}

const Returning = ({ game }) => html`
  <${Notice} title=${game.view.level ? t.way.backToGame : t.way.backToTable(game.view.code)}
    actions=${html`<${Button} onClick=${game.goHome}>${t.common.toStart}<//>`}>
    ${returningWords(game.view)}
  <//>`;

function Leaving({ game }) {
  const { code, level, line, waitingForHost } = game.view;
  const unheard = waitingForHost || line !== 'up'; // nobody is there to take the seat back, and maybe nobody ever will be
  return html`
    <${Notice} title=${level ? t.way.leavingGame : t.way.leavingTable(code)}
      actions=${html`
        <${Button} onClick=${() => game.resume(code)}>${level ? t.way.stayInGame : t.way.stayAtTable}<//>
        ${unheard && html`<${Button} onClick=${game.goHome}>${t.common.toStart}<//>`}`}>
      ${leavingWords(game.view)}
    <//>`;
}

const Closed = ({ game }) => html`
  <${Notice} title=${game.view.level ? t.way.gameGone : t.way.tableClosed(game.view.code)}
    actions=${html`<${Button} kind="gold" onClick=${() => location.assign(startAddress())}>${game.view.level ? t.common.toStart : t.way.another}<//>`}>
    ${closedWords(game.view)}
  <//>`;

const Replaced = ({ game }) => html`
  <${Notice} title=${t.way.otherTab}
    actions=${html`<${Button} kind="gold" onClick=${() => game.resume(game.view.code)}>${t.way.playHere}<//>`}>
    ${game.view.level ? t.way.gameElsewhere : t.way.tableElsewhere(game.view.code)}
  <//>`;
