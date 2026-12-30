// Lobby: friends take their seats before the deal, or the player chooses the bots.

import { html } from '../vendor/preact.js';
import { MAX_PLAYERS } from '../shared/rules.js';
import { CLOTHS, ROUNDS } from '../shared/table.js';
import { mayFallAsleep, sendInvite } from './device.js';
import { Button, CopyButton, Cup, FreeSeat, HowTo, Icon, Letters, QrCode, TellingButton, useTitle, useWide } from './parts.js';
import { friendsHost, inviteLink } from './place.js';
import { LEVELS, TURN_CHOICES, aloneWords, awayWords, count, deckWords, players, roundWords, stoppedWords } from './words.js';

const BOTS = Array.from({ length: MAX_PLAYERS - 1 }, (_, i) => i + 1);
const SEATS = ['top', 'left', 'right', 'left low', 'right low'];

/** Radio buttons as everyone knows them: Tab goes to the chosen one, and the arrow keys choose the next. */
const radio = (checked) => ({ type: 'button', role: 'radio', 'aria-checked': checked ? 'true' : 'false', tabindex: checked ? 0 : -1 });
const STEPS = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };
function chooseNext(event) {
  const step = STEPS[event.key];
  if (!step || event.altKey || event.metaKey) return; // with those the browser goes back
  event.preventDefault();
  if (event.repeat) return;
  const all = [...event.currentTarget.children];
  const next = all[(all.indexOf(event.target) + step + all.length) % all.length];
  next.focus();
  next.click();
}

export function Swatches({ game }) {
  const { cloth } = game.view.state.settings;
  return html`
    <div class="swatches" role="radiogroup" aria-label="Tablecloth" onKeyDown=${chooseNext}>
      ${CLOTHS.map((name) => html`
        <button ...${radio(name === cloth)} aria-label="${name[0].toUpperCase()}${name.slice(1)} cloth"
          class="swatch ${name}" onClick=${() => game.changeSettings({ cloth: name })}><span /></button>`)}
    </div>`;
}

/** One of a few. `items` are { value, short, long }: `short` is on the button, `long` is read out. */
const Choices = ({ label, items, chosen, choose }) => html`
  <div class="choices" role="radiogroup" aria-label=${label} onKeyDown=${chooseNext}>
    ${items.map(({ value, short, long }) => html`
      <button ...${radio(value === chosen)} aria-label=${long}
        onClick=${() => choose(value)}><span>${short}</span></button>`)}
  </div>`;
const numbers = (list, word) => list.map((n) => ({ value: n, short: n, long: count(n, word) }));

const seatedAt = (state) => Math.max(2, players.here(state).length);

/** The settings that change how the game is played. Fixed while a game is on. */
export function GameSettings({ game }) {
  const { state, level } = game.view;
  const { turnSeconds, rounds } = state.settings;
  return html`
    ${level && html`
      <div class="row"><span class="setting">Bots</span>
        <${Choices} label="Bots" items=${numbers(BOTS, 'bot')} chosen=${players.bots(state).length} choose=${(n) => game.changeBots({ count: n })} /></div>
      <div class="row"><span class="setting">How well they play</span>
        <${Choices} label="How well they play" items=${Object.entries(LEVELS).map(([value, name]) => ({ value, short: name, long: name }))}
          chosen=${level} choose=${(value) => game.changeBots({ level: value })} /></div>`}
    <div class="row"><span class="setting">Time per turn<small>60 s is official</small></span>
      <${Choices} label="Time per turn" items=${TURN_CHOICES} chosen=${turnSeconds} choose=${(value) => game.changeSettings({ turnSeconds: value })} /></div>
    <div class="row"><span class="setting">Rounds<small>${roundWords(rounds, seatedAt(state))}</small></span>
      <${Choices} label="Rounds" items=${numbers(ROUNDS, 'round')} chosen=${rounds} choose=${(n) => game.changeSettings({ rounds: n })} /></div>`;
}

/** What friends have to do to get here. */
export const HowToJoin = ({ host }) => html`<p>Nothing to install. Open <strong class="address">${host}</strong> and type this code, or scan the QR code.</p>`;
const NO_ADDRESS = 'This page only works on this computer. Friends need its address on your network, and this code.';

function Settings({ game }) {
  const seated = seatedAt(game.view.state);
  const deck = deckWords(seated);
  return html`
    <div class="rows">
      <${GameSettings} game=${game} />
      ${!game.view.level && html`<div class="row deck"><span>Tiles for ${seated} players</span><strong>${deck.tiles}, with ${deck.jokers} jokers</strong></div>`}
      <div class="row"><span>Tablecloth</span><${Swatches} game=${game} /></div>
    </div>`;
}

function Seat({ player, me, hosts, openSheet }) {
  const mark = player.bot ? html`<span class="bot-mark">Bot</span>` : hosts && html`<span class="host-mark">Host</span>`;
  const cup = html`<${Cup} player=${player} class=${player.connected ? '' : 'away'} />${mark}`;
  const words = html`<strong dir="auto">${me ? `You, as ${player.name}` : player.name}</strong>${!player.connected && html`<small>Away</small>`}`;
  if (player.connected && !player.canFree) return html`${cup}${words}`;
  return html`<button type="button" class="seat-button" onClick=${() => openSheet({ name: 'away', id: player.id })}>${cup}${words}</button>`;
}

/** Who sits where. `title` and `note` are for the bar at the top of a phone; what is on the cloth is given as children. */
function Stage({ state, openSheet, heading, title, note, back, children }) {
  const wide = useWide();
  const me = players.me(state);
  const others = state.players.filter((p) => p !== me);
  const withBots = players.bots(state).length > 0;
  return html`
    <div class="stage">
      <header class="bar">
        <button type="button" class="round" aria-label=${back.label} onClick=${back.go}><${Icon} name="back" /></button>
        ${wide
          ? html`<${Letters} text="RUMI" class="wordmark tiny" />`
          : html`<h1 ref=${heading} tabindex="-1">${title}</h1>${note && html`<span class="taken">${note}</span>`}`}
        <button type="button" class="round" aria-label="Menu" onClick=${() => openSheet({ name: 'menu' })}><${Icon} name="menu" /></button>
      </header>
      <${HowTo} openSheet=${openSheet} />
      <div class="seats">
        <div class="cloth-card">${children}</div>
        ${SEATS.map((spot, i) => html`
          <div class="seat ${spot}">
            ${others[i]
              ? html`<${Seat} player=${others[i]} hosts=${others[i].id === state.host} openSheet=${openSheet} />`
              : html`<${FreeSeat} />${!withBots && html`<span class="free-words">Free seat</span>`}`}
          </div>`)}
        <div class="seat bottom"><${Seat} player=${me} me hosts=${me.id === state.host && !withBots} /></div>
      </div>
    </div>`;
}

function Deal({ game }) {
  const { state, line } = game.view;
  const enough = players.here(state).length >= 2;
  const why = enough ? awayWords(state) : aloneWords(state);
  const ready = enough && line === 'up';
  return html`
    <div class="stack bottom deal">
      ${why && html`<p class="why" id="why">${why}</p>`}
      <${Button} kind=${ready ? 'gold' : 'off'} class="tall" disabled=${!ready}
        aria-describedby=${why ? 'why' : undefined} onClick=${game.start}>Deal the tiles<//>
    </div>`;
}

export const Lobby = ({ game, openSheet }) => html`<${game.view.level ? BotLobby : FriendsLobby} game=${game} openSheet=${openSheet} />`;

/** Nobody has to come, and nothing is lost by going back. */
function BotLobby({ game, openSheet }) {
  const { state } = game.view;
  const heading = useTitle();
  const wide = useWide();
  const deck = deckWords(seatedAt(state));
  return html`
    <main class="page split lobby">
      <${Stage} state=${state} openSheet=${openSheet} heading=${heading} title="Play with bots" back=${{ label: 'Back to the start', go: game.leave }}>
        <h2>You and ${count(players.bots(state).length, 'bot')}</h2><p>${deck.tiles} tiles, with ${deck.jokers} jokers</p>
      <//>
      <div class="side">
        ${wide && html`
          <div key="words" class="invite-words">
            <h1 ref=${heading} tabindex="-1">Play with bots</h1>
            <p>They play by the same rules as you and can’t see your tiles.</p>
          </div>`}
        <${Settings} key="settings" game=${game} />
        <${Deal} key="deal" game=${game} />
      </div>
    </main>`;
}

function FriendsLobby({ game, openSheet }) {
  const { state, address, online, hosting, outdated } = game.view;
  const heading = useTitle();
  const wide = useWide();
  const host = friendsHost(address);
  const link = inviteLink(state.code, address);
  const [first] = state.players;
  const title = first.id === state.you ? 'Your table' : `${first.name}’s table`;
  const taken = `${state.players.length} of 6 seats`;
  const stopped = stoppedWords(state);

  // Without the keys beside the seats, Preact mixes up their order when a tablet is turned.
  return html`
    <main class="page split lobby">
      <${Stage} state=${state} openSheet=${openSheet} heading=${heading} title=${title} note=${taken}
        back=${{ label: 'Leave the table', go: () => openSheet({ name: 'leave' }) }}>
        ${wide
          ? html`<h2>${taken} taken</h2><p role="status">${stopped ?? 'Anyone who arrives after the deal joins the next game.'}</p>`
          : html`<span>Table code</span><${Letters} text=${state.code} class="code" />`}
      <//>
      <div class="side">
        ${hosting && outdated === 'me' && html`
          <p key="version" class="note" role="status">Rumi has a new version, and a friend already uses it. <button type="button" onClick=${() => location.reload()}>Load the page again</button></p>`}
        ${stopped && !wide && html`<p key="note" class="note" role="status">${stopped}</p>`}
        ${wide ? html`
          <div key="words" class="invite-words">
            <h1 ref=${heading} tabindex="-1">Friends join from a phone or a computer</h1>
            ${host ? html`<${HowToJoin} host=${host} />` : html`<p>${NO_ADDRESS}</p>`}
          </div>
          <${Letters} key="code" text=${state.code} class="code big" />
          <div key="qr" class="qr-row">
            ${host && html`<${QrCode} text=${link} />`}
            <div class="stack">
              <${CopyButton} text=${link} done="Link copied">Copy the invite link<//>
              <${CopyButton} text=${state.code} done="Code copied">Copy code<//>
              <small>The code stops working when ${online ? 'the table closes' : 'everyone leaves'}.</small>
            </div>
          </div>` : html`
          <div key="invite" class="pair">
            <${TellingButton} icon="share" action=${async () => ({ copied: 'Link copied', failed: 'Didn’t work' })[await sendInvite(state.code, address)]}>Send invite<//>
            ${host
              ? html`<${Button} onClick=${() => openSheet({ name: 'invite' })}>QR code<//>`
              : html`<${CopyButton} text=${state.code} done="Code copied">Copy code<//>`}
          </div>
          ${!host && html`<p key="no-address">${NO_ADDRESS}</p>`}`}
        ${hosting && html`<p key="host" class="hint">You host this table. If you leave this page, the game waits until you are back.</p>`}
        ${mayFallAsleep() && html`<p key="hint" class="hint">Keep your screen on: set a longer auto-lock (iPhone) or screen timeout (Android).</p>`}
        <${Settings} key="settings" game=${game} />
        <${Deal} key="deal" game=${game} />
      </div>
    </main>`;
}
