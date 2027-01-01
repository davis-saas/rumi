// Lobby: friends take their seats before the deal, or the player chooses the bots.

import { html } from '../vendor/preact.js';
import { MAX_PLAYERS } from '../shared/rules.js';
import { CLOTHS, ROUNDS } from '../shared/table.js';
import { mayFallAsleep, sendInvite } from './device.js';
import { t } from './language.js';
import { Button, CopyButton, Cup, FreeSeat, HowTo, Icon, Letters, QrCode, Rich, TellingButton, useTitle, useWide } from './parts.js';
import { friendsHost, inviteLink } from './place.js';
import { LEVELS, aloneWords, awayWords, deckOf, players, roundWords, stoppedWords, turnChoices } from './words.js';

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

/** The same cloth for everyone at the table, so only who may change it needs to see this. */
export function ClothRow({ game }) {
  const { state } = game.view;
  return players.iLead(state) && html`<div class="row"><span>${t.settings.tablecloth}</span><${Swatches} game=${game} /></div>`;
}

/** Online the host can let in everybody, and not just who has the code. The others see it only if it is so. */
export function OpenRow({ game }) {
  const { state, online, level } = game.view;
  const { open } = state.settings;
  if (!online || level) return null;
  if (!players.iLead(state)) return open && html`<div class="row"><span>${t.settings.openTo}</span><strong>${t.settings.everyone}</strong></div>`;
  const items = [[true, t.settings.everyone], [false, t.settings.withCode]].map(([value, text]) => ({ value, short: text }));
  return html`
    <div class="row open-to"><span class="setting">${t.settings.openTo}${open && html`<small>${t.settings.openNote}</small>`}</span>
      <${Choices} label=${t.settings.openTo} items=${items} chosen=${open === true} choose=${(value) => game.changeSettings({ open: value })} /></div>`;
}

function Swatches({ game }) {
  const { cloth } = game.view.state.settings;
  return html`
    <div class="swatches" role="radiogroup" aria-label=${t.settings.tablecloth} onKeyDown=${chooseNext}>
      ${CLOTHS.map((name) => html`
        <button ...${radio(name === cloth)} aria-label=${t.settings.cloths[name]}
          class="swatch ${name}" onClick=${() => game.changeSettings({ cloth: name })}><span /></button>`)}
    </div>`;
}

/** One of a few. `items` are { value, short, long, lang }: `short` is on the button, `long` is read out, `lang` if it is in another language. */
export const Choices = ({ label, items, chosen, choose }) => html`
  <div class="choices" role="radiogroup" aria-label=${label} onKeyDown=${chooseNext}>
    ${items.map(({ value, short, long, lang }) => html`
      <button ...${radio(value === chosen)} aria-label=${long} lang=${lang}
        onClick=${() => choose(value)}><span>${short}</span></button>`)}
  </div>`;
const numbers = (list, long) => list.map((n) => ({ value: n, short: n, long: long(n) }));

const seatedAt = (state) => Math.max(2, players.here(state).length);

/** The settings that change how the game is played. Fixed while a game is on. Guests of a host only read them. */
export function GameSettings({ game }) {
  const { state, level } = game.view;
  const { turnSeconds, rounds } = state.settings;
  const mine = players.iLead(state);
  return html`
    ${level && html`
      <div class="row"><span class="setting">${t.settings.bots}</span>
        <${Choices} label=${t.settings.bots} items=${numbers(BOTS, t.settings.botCount)} chosen=${players.bots(state).length} choose=${(n) => game.changeBots({ count: n })} /></div>
      <div class="row"><span class="setting">${t.settings.howWell}</span>
        <${Choices} label=${t.settings.howWell} items=${LEVELS.map((value) => ({ value, short: t.settings.levels[value], long: t.settings.levels[value] }))}
          chosen=${level} choose=${(value) => game.changeBots({ level: value })} /></div>`}
    <div class="row"><span class="setting">${t.settings.time}<small>${t.settings.timeNote}</small></span>
      ${mine
        ? html`<${Choices} label=${t.settings.time} items=${turnChoices()} chosen=${turnSeconds} choose=${(value) => game.changeSettings({ turnSeconds: value })} />`
        : html`<strong>${t.settings.timeLong[turnSeconds]}</strong>`}</div>
    <div class="row"><span class="setting">${t.settings.rounds}${mine && html`<small>${roundWords(rounds, seatedAt(state))}</small>`}</span>
      ${mine
        ? html`<${Choices} label=${t.settings.rounds} items=${numbers(ROUNDS, t.settings.roundCount)} chosen=${rounds} choose=${(n) => game.changeSettings({ rounds: n })} />`
        : html`<strong>${roundWords(rounds, seatedAt(state))}</strong>`}</div>`;
}

/** What friends have to do to get here. */
export const HowToJoin = ({ host }) => html`<p><${Rich} text=${t.invite.howTo(host)} class="address" /></p>`;

function Settings({ game }) {
  const seated = seatedAt(game.view.state);
  const deck = deckOf(seated);
  return html`
    <div class="rows">
      <${OpenRow} game=${game} />
      <${GameSettings} game=${game} />
      ${!game.view.level && html`<div class="row deck"><span>${t.settings.tilesFor(seated)}</span><strong>${t.settings.tiles(deck.tiles, deck.jokers)}</strong></div>`}
      <${ClothRow} game=${game} />
    </div>`;
}

function Seat({ player, me, hosts, openSheet }) {
  const mark = player.bot ? html`<span class="bot-mark">${t.lobby.bot}</span>` : hosts && html`<span class="host-mark">${t.lobby.host}</span>`;
  const cup = html`<${Cup} player=${player} class=${player.connected ? '' : 'away'} />${mark}`;
  const words = html`<strong dir="auto">${me ? t.lobby.youAs(player.name) : player.name}</strong>${!player.connected && html`<small>${t.common.away}</small>`}`;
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
        <button type="button" class="round" aria-label=${t.common.menu} onClick=${() => openSheet({ name: 'menu' })}><${Icon} name="menu" /></button>
      </header>
      <${HowTo} openSheet=${openSheet} />
      <div class="seats">
        <div class="cloth-card">${children}</div>
        ${SEATS.map((spot, i) => html`
          <div class="seat ${spot}">
            ${others[i]
              ? html`<${Seat} player=${others[i]} hosts=${others[i].id === state.host} openSheet=${openSheet} />`
              : html`<${FreeSeat} />${!withBots && html`<span class="free-words">${t.lobby.freeSeat}</span>`}`}
          </div>`)}
        <div class="seat bottom"><${Seat} player=${me} me hosts=${me.id === state.host && !withBots} /></div>
      </div>
    </div>`;
}

/** The host deals. Guests see who they wait for. */
function Deal({ game }) {
  const { state, line } = game.view;
  const enough = players.here(state).length >= 2;
  const why = enough ? awayWords(state) : aloneWords(state);
  if (!players.iLead(state)) {
    return html`
      <div class="stack bottom deal">
        ${why && html`<p class="why">${why}</p>`}
        <p class="why" role="status">${t.lobby.hostDeals(players.host(state).name)}</p>
      </div>`;
  }
  const ready = enough && line === 'up';
  return html`
    <div class="stack bottom deal">
      ${why && html`<p class="why" id="why">${why}</p>`}
      <${Button} kind=${ready ? 'gold' : 'off'} class="tall" disabled=${!ready}
        aria-describedby=${why ? 'why' : undefined} onClick=${game.start}>${t.lobby.deal}<//>
    </div>`;
}

export const Lobby = ({ game, openSheet }) => html`<${game.view.level ? BotLobby : FriendsLobby} game=${game} openSheet=${openSheet} />`;

/** Nobody has to come, and nothing is lost by going back. */
function BotLobby({ game, openSheet }) {
  const { state } = game.view;
  const heading = useTitle();
  const wide = useWide();
  const deck = deckOf(seatedAt(state));
  return html`
    <main class="page split lobby">
      <${Stage} state=${state} openSheet=${openSheet} heading=${heading} title=${t.lobby.withBots} back=${{ label: t.lobby.toStart, go: game.leave }}>
        <h2>${t.lobby.youAndBots(players.bots(state).length)}</h2><p>${t.lobby.deck(deck.tiles, deck.jokers)}</p>
      <//>
      <div class="side">
        ${wide && html`
          <div key="words" class="invite-words">
            <h1 ref=${heading} tabindex="-1">${t.lobby.withBots}</h1>
            <p>${t.lobby.botsPlayFair}</p>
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
  const title = first.id === state.you ? t.lobby.yourTable : t.lobby.tableOf(first.name);
  const taken = state.players.length;
  const stopped = stoppedWords(state);

  // Without the keys beside the seats, Preact mixes up their order when a tablet is turned.
  return html`
    <main class="page split lobby">
      <${Stage} state=${state} openSheet=${openSheet} heading=${heading} title=${title} note=${t.lobby.seats(taken)}
        back=${{ label: t.common.leaveTable, go: () => openSheet({ name: 'leave' }) }}>
        ${wide
          ? html`<h2>${t.lobby.seatsTaken(taken)}</h2><p role="status">${stopped ?? t.lobby.lateFriends}</p>`
          : html`<span>${t.lobby.code}</span><${Letters} text=${state.code} class="code" />`}
      <//>
      <div class="side">
        ${hosting && outdated === 'me' && html`
          <p key="version" class="note" role="status">${t.lobby.newVersion}${' '}<button type="button" onClick=${() => location.reload()}>${t.common.reload}</button></p>`}
        ${stopped && !wide && html`<p key="note" class="note" role="status">${stopped}</p>`}
        ${wide ? html`
          <div key="words" class="invite-words">
            <h1 ref=${heading} tabindex="-1">${t.lobby.joinFrom}</h1>
            ${host ? html`<${HowToJoin} host=${host} />` : html`<p>${t.invite.onlyHere}</p>`}
          </div>
          <${Letters} key="code" text=${state.code} class="code big" />
          <div key="qr" class="qr-row">
            ${host && html`<${QrCode} text=${link} />`}
            <div class="stack">
              <${CopyButton} text=${link} done=${t.invite.linkCopied}>${t.invite.copyInvite}<//>
              <${CopyButton} text=${state.code} done=${t.invite.codeCopied}>${t.invite.copyCode}<//>
              <small>${online ? t.lobby.codeUntilClosed : t.lobby.codeUntilEmpty}</small>
            </div>
          </div>` : html`
          <div key="invite" class="pair">
            <${TellingButton} icon="share" says=${{ copied: t.invite.linkCopied, failed: t.invite.failed }}
              action=${() => sendInvite(state.code, address)}>${t.invite.send}<//>
            ${host
              ? html`<${Button} onClick=${() => openSheet({ name: 'invite' })}>${t.invite.qr}<//>`
              : html`<${CopyButton} text=${state.code} done=${t.invite.codeCopied}>${t.invite.copyCode}<//>`}
          </div>
          ${!host && html`<p key="no-address">${t.invite.onlyHere}</p>`}`}
        ${hosting && html`<p key="host" class="hint">${t.lobby.youHost}</p>`}
        ${mayFallAsleep() && html`<p key="hint" class="hint">${t.lobby.screenOn}</p>`}
        <${Settings} key="settings" game=${game} />
        <${Deal} key="deal" game=${game} />
      </div>
    </main>`;
}
