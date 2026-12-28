// Lobby: friends take their seats before the deal.

import { html } from '../vendor/preact.js';
import { CLOTHS, ROUNDS } from '../shared/table.js';
import { mayFallAsleep, sendInvite } from './device.js';
import { Button, CopyButton, Cup, FreeSeat, Icon, Letters, QrCode, TellingButton, useTitle, useWide } from './parts.js';
import { friendsHost, inviteLink } from './place.js';
import { TURN_CHOICES, aloneWords, awayWords, count, deckWords, players, roundWords, stoppedWords } from './words.js';

const SEATS = ['top', 'left', 'right', 'left low', 'right low'];

export function Swatches({ game }) {
  const { cloth } = game.view.state.settings;
  return html`
    <div class="swatches" role="radiogroup" aria-label="Tablecloth">
      ${CLOTHS.map((name) => html`
        <button type="button" role="radio" aria-checked=${name === cloth ? 'true' : 'false'} aria-label="${name[0].toUpperCase()}${name.slice(1)} cloth"
          class="swatch ${name}" onClick=${() => game.changeSettings({ cloth: name })}><span /></button>`)}
    </div>`;
}

const TurnTime = ({ game }) => html`
  <div class="choices" role="radiogroup" aria-label="Time per turn">
    ${TURN_CHOICES.map(({ seconds, short, long }) => html`
      <button type="button" role="radio" aria-label=${long}
        aria-checked=${seconds === game.view.state.settings.turnSeconds ? 'true' : 'false'}
        onClick=${() => game.changeSettings({ turnSeconds: seconds })}><span>${short}</span></button>`)}
  </div>`;

const Rounds = ({ game }) => html`
  <div class="choices" role="radiogroup" aria-label="Rounds">
    ${ROUNDS.map((rounds) => html`
      <button type="button" role="radio" aria-label=${count(rounds, 'round')}
        aria-checked=${rounds === game.view.state.settings.rounds ? 'true' : 'false'}
        onClick=${() => game.changeSettings({ rounds })}><span>${rounds}</span></button>`)}
  </div>`;

const seatedAt = (state) => Math.max(2, players.here(state).length);

/** The two settings that change how the game is played. Fixed while a game is on. */
export function GameSettings({ game }) {
  const { state } = game.view;
  return html`
    <div class="row"><span class="setting">Time per turn<small>60 s is official</small></span><${TurnTime} game=${game} /></div>
    <div class="row"><span class="setting">Rounds<small>${roundWords(state.settings.rounds, seatedAt(state))}</small></span><${Rounds} game=${game} /></div>`;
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
      <div class="row deck"><span>Tiles for ${seated} players</span><strong>${deck.tiles}, with ${deck.jokers} jokers</strong></div>
      <div class="row"><span>Tablecloth</span><${Swatches} game=${game} /></div>
    </div>`;
}

function Seat({ player, me, hosts, openSheet }) {
  const cup = html`<${Cup} player=${player} class=${player.connected ? '' : 'away'} />${hosts && html`<span class="host-mark">Host</span>`}`;
  const words = html`<strong dir="auto">${me ? `You, as ${player.name}` : player.name}</strong>${!player.connected && html`<small>Away</small>`}`;
  if (player.connected && !player.canFree) return html`${cup}${words}`;
  return html`<button type="button" class="seat-button" onClick=${() => openSheet({ name: 'away', id: player.id })}>${cup}${words}</button>`;
}

export function Lobby({ game, openSheet }) {
  const { state, address, line, online, hosting, outdated } = game.view;
  const heading = useTitle();
  const wide = useWide();
  const host = friendsHost(address);
  const link = inviteLink(state.code, address);
  const me = players.me(state);
  const others = state.players.filter((p) => p !== me);
  const [first] = state.players;
  const title = first === me ? 'Your table' : `${first.name}’s table`;
  const taken = `${state.players.length} of 6 seats`;
  const enough = players.here(state).length >= 2;
  const why = enough ? awayWords(state) : aloneWords(state);
  const stopped = stoppedWords(state);
  const ready = enough && line === 'up';

  const deal = html`
    <div key="deal" class="stack bottom deal">
      ${why && html`<p class="why" id="why">${why}</p>`}
      <${Button} kind=${ready ? 'gold' : 'off'} class="tall" disabled=${!ready}
        aria-describedby=${why ? 'why' : undefined} onClick=${game.start}>Deal the tiles<//>
    </div>`;

  // Without the keys beside the seats, Preact mixes up their order when a tablet is turned.
  return html`
    <main class="page split lobby">
      <div class="stage">
        <header class="bar">
          <button type="button" class="round" aria-label="Leave the table" onClick=${() => openSheet({ name: 'leave' })}><${Icon} name="back" /></button>
          ${wide ? html`<${Letters} text="RUMI" class="wordmark tiny" />` : html`<h1 ref=${heading} tabindex="-1">${title}</h1><span class="taken">${taken}</span>`}
          <button type="button" class="round" aria-label="Menu" onClick=${() => openSheet({ name: 'menu' })}><${Icon} name="menu" /></button>
        </header>
        <div class="seats">
          <div class="cloth-card">
            ${wide
              ? html`<h2>${taken} taken</h2><p role="status">${stopped ?? 'Anyone who arrives after the deal joins the next game.'}</p>`
              : html`<span>Table code</span><${Letters} text=${state.code} class="code" />`}
          </div>
          ${SEATS.map((spot, i) => html`
            <div class="seat ${spot}">
              ${others[i]
                ? html`<${Seat} player=${others[i]} hosts=${others[i].id === state.host} openSheet=${openSheet} />`
                : html`<${FreeSeat} /><span class="free-words">Free seat</span>`}
            </div>`)}
          <div class="seat bottom"><${Seat} player=${me} me hosts=${me.id === state.host} /></div>
        </div>
      </div>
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
        ${deal}
      </div>
    </main>`;
}
