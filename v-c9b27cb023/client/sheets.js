// The small sheets that slide over the page: menu, how to play, all the rules, the QR code, leaving, and a friend who is away.

import { html, useLayoutEffect, useRef } from '../vendor/preact.js';
import { Cards } from './guide.js';
import { GameSettings, HowToJoin, Swatches } from './lobby.js';
import { Button, CopyButton, Cup, Icon, Letters, LineDown, QrCode, Tile, useClock } from './parts.js';
import { friendsHost, inviteLink } from './place.js';
import { LEVELS, count, lineWords, players, turnWords, whenFreeWords } from './words.js';

const LICENCES = new URL('licenses.txt', import.meta.url).href; // next to this file, wherever the page is

const NEWS = { playing: 'The game has started', roundOver: 'The game is over' };

/** What a sheet must not hide: the line is lost, my turn has begun, or a game has begun or ended since the sheet opened. */
function Meanwhile({ game, onClose }) {
  const { turn, state, place } = game.view;
  const clock = useClock(turn && state.turn, game.view);
  const before = useRef(state?.phase);
  if (place !== 'seated') return null; // on the start page nothing goes on
  if (lineWords(game.view)) return html`<${LineDown} game=${game} />`;
  const news = turn ? `Your turn${clock ? `, ${clock.text}` : ''}` : state.phase !== before.current && NEWS[state.phase];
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
          <button type="button" class="round" aria-label="Close" onClick=${onClose}><${Icon} name="close" /></button></header>
        ${children}
      </div>
    </dialog>`;
}

export function Sheets({ game, sheet, openSheet }) {
  const close = () => openSheet(null);
  switch (sheet?.name) {
    case 'menu': return html`<${Menu} key="menu" game=${game} close=${close} openSheet=${openSheet} />`;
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
    <${Sheet} game=${game} title="Friends join here" onClose=${close}>
      <${HowToJoin} host=${friendsHost(address)} />
      <div class="invite-sheet"><${Letters} text=${state.code} class="code" /><${QrCode} text=${link} /></div>
      <div class="pair">
        <${CopyButton} text=${link} done="Link copied">Copy link<//>
        <${CopyButton} text=${state.code} done="Code copied">Copy code<//>
      </div>
    <//>`;
}

/** After the last game a new deal wipes the result that everyone may still be looking at. */
function Again({ game, close }) {
  const { state, line } = game.view;
  const late = state.phase !== 'roundOver'; // someone else was faster
  useLayoutEffect(() => { if (late) close(); }, [late]);
  return html`
    <${Sheet} game=${game} title="Start a new match?" onClose=${close}>
      <p>This result goes away for everyone, and all games won and points start again at 0.</p>
      <div class="stack">
        <${Button} class="tall" disabled=${line !== 'up'} onClick=${() => { game.start(); close(); }}>Start now<//>
        <${Button} kind="gold" class="tall" onClick=${close}>Not yet<//>
      </div>
    <//>`;
}

function Menu({ game, close, openSheet }) {
  const { state, sound, address, level } = game.view;
  const playing = state.phase === 'playing';
  return html`
    <${Sheet} game=${game} title=${level ? 'Menu' : `Table ${state.code}`} onClose=${close}>
      <div class="stack">
        ${!level && html`<${CopyButton} text=${inviteLink(state.code, address)} done="Link copied">Copy the invite link<//>`}
        <${Button} icon="help" onClick=${() => openSheet({ name: 'guide' })}>How to play<//>
        <${Button} icon=${sound ? 'sound' : 'mute'} aria-pressed=${sound ? 'true' : 'false'} onClick=${() => game.setSound(!sound)}>
          ${sound ? 'Sound is on' : 'Sound is off'}<//>
        <div class="rows">
          ${state.phase === 'roundOver' && html`<${GameSettings} game=${game} />`}
          ${playing && level && html`<div class="row"><span class="setting">Bots<small>Can change after this game</small></span><strong>${LEVELS[level]}</strong></div>`}
          ${playing && html`<div class="row"><span class="setting">Time per turn<small>Can change after this game</small></span><strong>${turnWords(state.settings.turnSeconds)}</strong></div>`}
          <div class="row"><span>Tablecloth</span><${Swatches} game=${game} /></div>
        </div>
        <${Button} icon="door" onClick=${() => openSheet({ name: 'leave' })}>Leave the ${level ? 'game' : 'table'}<//>
      </div>
    <//>`;
}

function Leave({ game, close }) {
  const { state, hosting, level } = game.view;
  const playing = state.phase === 'playing' && players.me(state).inRound;
  const stops = playing && state.order.length === 2;
  const what = level ? 'game' : 'table';
  return html`
    <${Sheet} game=${game} title="Leave the ${what}?" onClose=${close}>
      <p>${level
        ? 'If you leave, the game ends and its scores are gone. To take a break, close the page: the game waits until you are back.'
        : state.players.length === 1
        ? 'You are the last one here, so the table closes and its code stops working.'
        : hosting
        ? 'You host this table. If you leave, it closes for everyone. To take a break, close the page: the game waits until you are back.'
        : playing
        ? `Your tiles go back in the pile and your score is gone. ${stops ? 'A game needs two, so it stops without a score, and the next match starts at 0. ' : ''}To take a break, close the page: your seat is kept, but you draw a tile each time you miss a turn.`
        : 'You give up your seat and your score. You can sit down again with the code, starting at 0.'}</p>
      <div class="stack">
        <${Button} class="tall" onClick=${game.leave}>Leave the ${what}<//>
        <${Button} kind="gold" class="tall" onClick=${close}>Stay<//>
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
  const title = here ? `${player.name} is at the table` : player.connected ? `${player.name} isn’t moving` : `${player.name} is away`;
  const now = here ? 'You host this table, so you can free their seat.'
    : player.connected ? 'It is their turn, but nothing has come from them for 3 minutes.'
    : inGame ? `Their seat and ${count(player.tileCount, 'tile')} are kept, and their turns are short.`
    : 'Their seat is kept so they can come back.';
  const then = inGame && state.order.length === 2
    ? 'A game needs two: if you free the seat, it stops without a score, and the next match starts at 0 for everyone.'
    : inGame ? 'If you free the seat, their tiles go back in the pile, and their games won and points are gone.'
    : `If you free it, someone else can sit there${state.phase === 'lobby' ? '' : ', and their games won and points are gone'}.`;
  return html`
    <${Sheet} game=${game} title=${title} onClose=${close}>
      <div class="away-words"><${Cup} player=${player} class=${here ? '' : 'away'} /><p>${hosts ? 'The table is on their device, so the game waits until they are back.' : `${now} ${then}`}</p></div>
      <div class="stack">
        <${Button} kind="gold" class="tall" onClick=${close}>Keep their seat<//>
        ${player.canFree
          ? html`<${Button} class="tall" disabled=${line !== 'up'} onClick=${() => { game.remove(id); close(); }}>Free the seat<//>`
          : !hosts && html`<p class="why later">${whenFreeWords(state, player)}</p>`}
      </div>
    <//>`;
}

const Guide = ({ game, close, openSheet }) => html`
  <${Sheet} game=${game} title="How to play" class="guide" onClose=${close}><${Cards} close=${close} openSheet=${openSheet} /><//>`;

/** Tiles laid out as an example; `|` leaves a space between two sets. */
const Example = ({ tiles, label }) => html`
  <div class="example" role="img" aria-label=${label}>
    ${tiles.split(' ').map((t, i) => (t === '|' ? html`<span class="between" />` : html`<${Tile} id="${t}-${i}" aria-hidden="true" />`))}
  </div>`;

// docs/RULES.md for players: all of it but what the screens say themselves when someone joins, leaves or drops out.
function AllTheRules({ game, close }) {
  const { online, level } = game.view;
  const withBots = level !== null;
  return html`
    <${Sheet} game=${game} title="All the rules" class="rules" onClose=${close}>
      <div class="how">
        <p>Be the first to empty your rack. You do that by laying tiles on the table in sets.</p>

        <h3>On this screen</h3>
        <ul>
          <li>To move a tile, drag it. Or tap it, and then tap where it goes.</li>
          <li>A gold line around tiles on your rack marks a set that is ready to play.</li>
          ${!withBots && html`<li>Your friends see a tile as soon as it lies on the table.</li>`}
        </ul>

        <h3>Sets</h3>
        <p>A <strong>group</strong> is one number in three or four different colours.</p>
        <${Example} tiles="r7 b7 k7" label="Red 7, blue 7, black 7" />
        <p>A <strong>run</strong> is three or more numbers in a row, all in one colour. 1 is always the lowest, so it can’t follow 13.</p>
        <${Example} tiles="b4 b5 b6 b7" label="Blue 4, 5, 6, 7" />

        <h3>The deal</h3>
        <p>Everyone draws a tile, and the highest number starts. Those tiles go back, and everyone gets 14. The rest are the pile.</p>
        <p>Up to four people play with 106 tiles, and 2 of those are jokers. Five or six play with 160, and 4 are jokers.</p>

        <h3>Your first move</h3>
        <p>Lay down new sets worth 30 points or more in total, all from your own rack. A tile is worth its number. A joker is worth the tile it stands for. You can’t touch the rest of the table yet.</p>

        <h3>Every turn</h3>
        <p>Play at least one tile, or draw one from the pile. You may draw even when you could play.</p>
        <p>Drawing ends your turn, so a new tile has to wait until your next one.</p>

        <h3>Moving the table around</h3>
        <p>After your first move you can add to any set, split it, or take it apart to build others. Red 4 to 8 and one more red 6 make two runs:</p>
        <${Example} tiles="r4 r5 r6 | r6 r7 r8" label="Red 4, 5, 6 and red 6, 7, 8" />
        <p>When you end your turn, every set has to be whole and no tile left over. Tiles from the table never go to your rack.</p>

        <h3>Jokers</h3>
        <p>A joker stands for one exact tile and stays that tile while it lies there. This one is the orange 10:</p>
        <${Example} tiles="o9 J o11" label="Orange 9, joker, orange 11" />
        <p>After your first move you can free it. Put the real tile in its place, or move tiles so that its set holds without it. In a group of three, either missing colour will do.</p>
        <p>A free joker can be any tile again. You have to play it in the same turn, in a new set. It can’t join a set that was already there. As always, you also play a tile from your rack.</p>

        <h3>The clock</h3>
        <p>A turn lasts one minute, unless your table chose another time. When it runs out:</p>
        <ul>
          <li>You played nothing: you draw a tile.</li>
          <li>Your move is complete: it counts.</li>
          <li>Your move isn’t finished or allowed yet, for example a set is unfinished, a first move is under 30, or a free joker has no new set: everything goes back and you draw 3.</li>
        </ul>
        <p>${withBots
          ? 'If you close the page, the game waits until you are back.'
          : `If you close the page or lose the connection, your turns last 20 seconds at most, even without a time limit.${online ? ' If the host does, the game waits.' : ''}`}</p>

        <h3>The end of a game</h3>
        <p>Whoever empties their rack first calls “Rumi!” and wins. If the pile runs out, play goes on until everyone has passed in a row. Then the rack with the fewest points wins. If two are equal, the one with fewer tiles wins. If that is equal too, whoever comes first in turn order wins.</p>

        <h3>Points</h3>
        <p>Everyone else loses the numbers left on their rack, and 30 for a joker. The winner gets all those points.</p>
        <p>If nobody emptied their rack, you lose only what you hold above the winner.</p>

        <h3>Winning the match</h3>
        <p>A round is one game for each player: with four of you, four games. Your table chooses 1, 2 or 3 rounds.</p>
        <p>Whoever wins the most games wins the match. Points only break a tie, and if those are equal too, the win is shared.${!withBots && ' A friend who arrives late joins from the next game with no points.'}</p>
        <p class="licences"><a href=${LICENCES} target="_blank" rel="noopener">Licences of the software in this page</a></p>
      </div>
      <${Button} kind="gold" class="tall" onClick=${close}>Got it<//>
    <//>`;
}
