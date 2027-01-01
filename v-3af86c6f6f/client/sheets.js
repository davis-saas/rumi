// The small sheets that slide over the page: menu, settings, how to play, all the rules, the QR code, leaving, and a friend who is away.

import { html, useLayoutEffect, useRef } from '../vendor/preact.js';
import { Cards } from './guide.js';
import { TEXTS, language, t } from './language.js';
import { Choices, ClothRow, GameSettings, HowToJoin, OpenRow } from './lobby.js';
import { Button, CopyButton, Cup, Icon, Letters, LineDown, QrCode, Rich, Tile, useClock } from './parts.js';
import { friendsHost, inviteLink } from './place.js';
import { lineWords, players, whenFreeWords } from './words.js';

const LICENCES = new URL('licenses.txt', import.meta.url).href; // next to this file, wherever the page is

/** What a sheet must not hide: the line is lost, my turn has begun, or a game has begun or ended since the sheet opened. */
function Meanwhile({ game, onClose }) {
  const { turn, state, place } = game.view;
  const clock = useClock(turn && state.turn, game.view);
  const before = useRef(state?.phase);
  if (place !== 'seated') return null; // on the start page nothing goes on
  if (lineWords(game.view)) return html`<${LineDown} game=${game} />`;
  const changed = state.phase !== before.current && { playing: t.meanwhile.started, roundOver: t.meanwhile.over }[state.phase];
  const news = !turn ? changed : clock ? t.meanwhile.turnTime(clock.text) : t.meanwhile.turn;
  return news && html`<button type="button" class="line-down my-turn" onClick=${onClose}>${news}</button>`;
}

function Sheet({ game, title, class: extra = '', onClose, children }) {
  const dialog = useRef(null);
  const pressed = useRef(null); // marking words can end beside the sheet, and that is no wish to close it
  useLayoutEffect(() => {
    dialog.current.showModal();
    return () => dialog.current?.close();
  }, []);
  return html`
    <dialog ref=${dialog} class="sheet ${extra}" aria-labelledby="sheet-title" onCancel=${(e) => { e.preventDefault(); onClose(); }}
      onPointerDown=${(e) => { pressed.current = e.target; }}
      onClick=${(e) => { if (e.target === dialog.current && pressed.current === dialog.current) onClose(); }}>
      <${Meanwhile} game=${game} onClose=${onClose} />
      <div class="sheet-body">
        <header><h2 id="sheet-title">${title}</h2>
          <button type="button" class="round" aria-label=${t.common.close} onClick=${onClose}><${Icon} name="close" /></button></header>
        ${children}
      </div>
    </dialog>`;
}

export function Sheets({ game, sheet, openSheet }) {
  const close = () => openSheet(null);
  switch (sheet?.name) {
    case 'menu': return html`<${Menu} key="menu" game=${game} close=${close} openSheet=${openSheet} />`;
    case 'settings': return html`<${Settings} key="settings" game=${game} close=${close} />`;
    case 'guide': return html`<${Guide} key="guide" game=${game} close=${close} openSheet=${openSheet} />`;
    case 'help': return html`<${AllTheRules} key="help" game=${game} close=${close} />`;
    case 'invite': return html`<${Invite} key="invite" game=${game} close=${close} />`;
    case 'again': return html`<${Again} key="again" game=${game} close=${close} />`;
    case 'leave': return html`<${Leave} key="leave" game=${game} close=${close} />`;
    case 'away': return html`<${Away} key="away" game=${game} id=${sheet.id} close=${close} />`;
    default: return null;
  }
}

/** For friends in the same room. On a phone there is no space for it beside the seats. */
function Invite({ game, close }) {
  const { state, address } = game.view;
  const link = inviteLink(state.code, address);
  return html`
    <${Sheet} game=${game} title=${t.invite.title} onClose=${close}>
      <${HowToJoin} host=${friendsHost(address)} />
      <div class="invite-sheet"><${Letters} text=${state.code} class="code" /><${QrCode} text=${link} /></div>
      <div class="pair">
        <${CopyButton} text=${link} done=${t.invite.linkCopied}>${t.invite.copyLink}<//>
        <${CopyButton} text=${state.code} done=${t.invite.codeCopied}>${t.invite.copyCode}<//>
      </div>
    <//>`;
}

/** After the last game a new deal wipes the result that everyone may still be looking at. */
function Again({ game, close }) {
  const { state, line } = game.view;
  const late = state.phase !== 'roundOver'; // someone else was faster
  useLayoutEffect(() => { if (late) close(); }, [late]);
  return html`
    <${Sheet} game=${game} title=${t.again.title} onClose=${close}>
      <p>${t.again.line}</p>
      <div class="stack">
        <${Button} class="tall" disabled=${line !== 'up'} onClick=${() => { game.start(); close(); }}>${t.again.start}<//>
        <${Button} kind="gold" class="tall" onClick=${close}>${t.again.notYet}<//>
      </div>
    <//>`;
}

const SoundButton = ({ game }) => {
  const { sound } = game.view;
  return html`
    <${Button} icon=${sound ? 'sound' : 'mute'} aria-pressed=${sound ? 'true' : 'false'} onClick=${() => game.setSound(!sound)}>
      ${sound ? t.settings.soundOn : t.settings.soundOff}<//>`;
};

/** Named in every language, so that somebody who can't read the present one finds it. */
function LanguageRow({ game }) {
  const languages = Object.entries(TEXTS);
  const label = languages.map(([, text]) => text.language).join(' / ');
  return html`
    <div class="row"><span>${label}</span>
      <${Choices} label=${label} items=${languages.map(([value, { ownName }]) => ({ value, short: ownName, long: ownName, lang: value }))}
        chosen=${language} choose=${game.setLanguage} /></div>`;
}

/** What one can choose before there is a table. */
const Settings = ({ game, close }) => html`
  <${Sheet} game=${game} title=${t.settings.title} onClose=${close}>
    <div class="stack">
      <div class="rows"><${LanguageRow} game=${game} /></div>
      <${SoundButton} game=${game} />
    </div>
  <//>`;

function Menu({ game, close, openSheet }) {
  const { state, address, level } = game.view;
  const playing = state.phase === 'playing';
  return html`
    <${Sheet} game=${game} title=${level ? t.common.menu : t.common.table(state.code)} onClose=${close}>
      <div class="stack">
        ${!level && html`<${CopyButton} text=${inviteLink(state.code, address)} done=${t.invite.linkCopied}>${t.invite.copyInvite}<//>`}
        <${Button} icon="help" onClick=${() => openSheet({ name: 'guide' })}>${t.common.howToPlay}<//>
        <${SoundButton} game=${game} />
        <div class="rows">
          ${state.phase === 'roundOver' && html`<${GameSettings} game=${game} />`}
          ${playing && level && html`<div class="row"><span class="setting">${t.settings.botLevel}<small>${t.settings.fixed}</small></span><strong>${t.settings.levels[level]}</strong></div>`}
          ${playing && html`<div class="row"><span class="setting">${t.settings.time}<small>${t.settings.fixed}</small></span><strong>${t.settings.timeLong[state.settings.turnSeconds]}</strong></div>`}
          <${OpenRow} game=${game} />
          <${ClothRow} game=${game} />
          <${LanguageRow} game=${game} />
        </div>
        <${Button} icon="door" onClick=${() => openSheet({ name: 'leave' })}>${level ? t.common.leaveGame : t.common.leaveTable}<//>
      </div>
    <//>`;
}

function Leave({ game, close }) {
  const { state, hosting, level } = game.view;
  const playing = state.phase === 'playing' && players.me(state).inRound;
  const stops = playing && state.order.length === 2;
  return html`
    <${Sheet} game=${game} title=${level ? t.leave.gameTitle : t.leave.tableTitle} onClose=${close}>
      <p>${level
        ? t.leave.game
        : state.players.length === 1
        ? t.leave.lastOne
        : hosting
        ? t.leave.host
        : playing
        ? (stops ? t.leave.playingTwo : t.leave.playing)
        : t.leave.notPlaying}</p>
      <div class="stack">
        <${Button} class="tall" onClick=${game.leave}>${level ? t.common.leaveGame : t.common.leaveTable}<//>
        <${Button} kind="gold" class="tall" onClick=${close}>${t.leave.stay}<//>
      </div>
    <//>`;
}

/** A friend who is away, or who lets their turn go on and on. Online also anyone at all between two games, for the host. */
function Away({ game, id, close }) {
  const { state, line } = game.view;
  const player = players.get(state, id);
  const back = !player || (player.connected && !player.canFree);
  useLayoutEffect(() => { if (back) close(); }, [back]);
  if (back) return null;
  const inGame = player.inRound && state.phase === 'playing';
  const here = player.connected && state.phase !== 'playing';
  const hosts = id === state.host;
  const title = (here ? t.away.here : player.connected ? t.away.notMoving : t.away.away)(player.name);
  const now = here ? t.away.nowHere
    : player.connected ? t.away.nowNotMoving
    : inGame ? t.away.nowPlaying(player.tileCount)
    : t.away.nowKept;
  const then = inGame
    ? (state.order.length === 2 ? t.away.thenStops : t.away.thenPlaying)
    : state.phase === 'lobby' ? t.away.thenLobby : t.away.thenBetween;
  const barred = here && player.canFree ? ` ${t.away.thenBarred(player.name)}` : '';
  return html`
    <${Sheet} game=${game} title=${title} onClose=${close}>
      <div class="away-words"><${Cup} player=${player} class=${here ? '' : 'away'} /><p>${hosts ? t.away.hosts(player.name) : `${now} ${then}${barred}`}</p></div>
      <div class="stack">
        <${Button} kind="gold" class="tall" onClick=${close}>${t.away.keep}<//>
        ${player.canFree
          ? html`<${Button} class="tall" disabled=${line !== 'up'} onClick=${() => { game.remove(id); close(); }}>${t.away.free}<//>`
          : !hosts && html`<p class="why later">${whenFreeWords(state, player)}</p>`}
      </div>
    <//>`;
}

const Guide = ({ game, close, openSheet }) => html`
  <${Sheet} game=${game} title=${t.common.howToPlay} class="guide" onClose=${close}><${Cards} close=${close} openSheet=${openSheet} /><//>`;

/** Tiles laid out as an example; `|` leaves a space between two sets. */
const Example = ({ tiles, label }) => html`
  <div class="example" role="img" aria-label=${label}>
    ${tiles.split(' ').map((t, i) => (t === '|' ? html`<span class="between" />` : html`<${Tile} id="${t}-${i}" aria-hidden="true" />`))}
  </div>`;

// docs/RULES.md for players: all of it but what the screens say themselves when someone joins, leaves or drops out.
function AllTheRules({ game, close }) {
  const { online, level } = game.view;
  const withBots = level !== null;
  const { rules } = t;
  return html`
    <${Sheet} game=${game} title=${rules.title} class="rules" onClose=${close}>
      <div class="how">
        <p>${rules.goal}</p>

        <h3>${rules.screen}</h3>
        <ul>
          <li>${rules.screenMove}</li>
          <li>${rules.screenReady}</li>
          <li>${rules.screenMarks}</li>
          ${!withBots && html`<li>${rules.screenFriends}</li>`}
        </ul>

        <h3>${rules.sets}</h3>
        <p><${Rich} text=${rules.group} /></p>
        <${Example} tiles="r7 b7 k7" label=${rules.groupExample} />
        <p><${Rich} text=${rules.run} /></p>
        <${Example} tiles="b4 b5 b6 b7" label=${rules.runExample} />

        <h3>${rules.deal}</h3>
        <p>${rules.dealDraw}</p>
        <p>${rules.dealTiles}</p>

        <h3>${rules.first}</h3>
        <p>${rules.firstLine}</p>

        <h3>${rules.turn}</h3>
        <p>${rules.turnPlay}</p>
        <p>${rules.turnDraw}</p>

        <h3>${rules.table}</h3>
        <p>${rules.tableMove}</p>
        <${Example} tiles="r4 r5 r6 | r6 r7 r8" label=${rules.tableExample} />
        <p>${rules.tableWhole}</p>

        <h3>${rules.jokers}</h3>
        <p>${rules.jokerIs}</p>
        <${Example} tiles="o9 J o11" label=${rules.jokerExample} />
        <p>${rules.jokerFree}</p>
        <p>${rules.jokerLeaves}</p>

        <h3>${rules.clock}</h3>
        <p>${rules.clockLasts}</p>
        <ul>
          <li>${rules.clockNothing}</li>
          <li>${rules.clockComplete}</li>
          <li>${rules.clockUnfinished}</li>
        </ul>
        <p>${withBots ? rules.clockBots : online ? `${rules.clockAway} ${rules.clockAwayHost}` : rules.clockAway}</p>

        <h3>${rules.end}</h3>
        <p>${rules.endLine}</p>

        <h3>${rules.points}</h3>
        <p>${rules.pointsLose}</p>
        <p>${rules.pointsPile}</p>

        <h3>${rules.match}</h3>
        <p>${rules.matchRound}</p>
        <p>${withBots ? rules.matchWin : `${rules.matchWin} ${rules.matchLate}`}</p>
        <p class="licences"><a href=${LICENCES} target="_blank" rel="noopener">${rules.licences}</a></p>
      </div>
      <${Button} kind="gold" class="tall" onClick=${close}>${t.guide.gotIt}<//>
    <//>`;
}
