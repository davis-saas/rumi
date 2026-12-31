// A game has ended: who won it, how the match stands, and the next deal.

import { html, useLayoutEffect, useRef, useState } from '../vendor/preact.js';
import { sortByColor } from '../shared/rules.js';
import { t } from './language.js';
import { Button, Cup, Icon, Tile, useClock, useMedia, useSettled, useSize, useTitle } from './parts.js';
import { awayWords, gameWords, jokerPlaces, nextGame, pileRanOutWords, players, signed } from './words.js';

const STRAY = [['r9-0', 'a'], ['k4-0', 'b'], ['b12-0', 'c'], ['o5-0', 'd']]; // tiles lying about, for looks

/** Sat down for the next game, so not part of the scores yet. */
const isNew = ({ player, played }) => !played && player.wins === 0 && player.score === 0;

/** Everyone at the table and everyone who played, best first: most games won, then most points. New friends come last. */
function scoreRows(state) {
  const { result } = state;
  // What people who left had won is only kept for the end of the match.
  const known = result.standings ?? result.order.map((id) => ({ id, name: result.names[id], cup: result.cups[id], wins: null, score: null }));
  const gone = known.filter(({ id }) => !players.get(state, id));
  const row = (player, left) => ({ id: player.id, player, played: result.order.includes(player.id), left });
  const level = ({ player: { wins, score } }) => (wins === null ? [-1, 0] : [wins, score]);
  return [...state.players.map((player) => row(player, false)), ...gone.map((player) => row(player, true))].sort((a, b) => {
    if (isNew(a) !== isNew(b)) return isNew(a) ? 1 : -1;
    const [aWins, aScore] = level(a);
    const [bWins, bScore] = level(b);
    return bWins - aWins || bScore - aScore;
  });
}

function rowNote(row) {
  if (row.left) return t.over.left;
  if (!row.player.connected) return t.common.away;
  if (row.played) return null;
  return isNew(row) ? t.over.joinsNow : t.over.satOut;
}

const BESIDE = 132; // px that a name and the tiles after it share at most. If they need more, the tiles need a line of their own
const fitsBeside = (name, tiles, room) => Math.max(52, name.length * 9) + tiles * 26 <= (tiles > 2 ? room : BESIDE); // "2 tiles" is as wide as they are

/** The px they have on this page. On some phones, and on most of them held sideways, that is a little less. */
function useRoom(scores) {
  const size = useSize(scores);
  const [room, setRoom] = useState(BESIDE);
  useLayoutEffect(() => {
    const columns = getComputedStyle(scores.current.firstElementChild).gridTemplateColumns.split(' ');
    setRoom(Math.min(BESIDE, parseFloat(columns[1]) + parseFloat(columns[2])));
  }, [size]);
  return room;
}

/** Where the page isn't `roomy`, the row stays one low line: tiles that need a second one wait for a tap on "9 tiles". */
function Row({ row, state, room, roomy, openSheet }) {
  const { id, player, played, left } = row;
  const [open, setOpen] = useState(false);
  const rack = sortByColor(state.result.racks[id] ?? []);
  const name = id === state.you ? t.common.you : player.name;
  const long = rack.length > 0 && !fitsBeside(name, rack.length, room);
  const folds = long && !roomy;
  const note = rowNote(row);
  const best = state.match.over && state.match.winnerIds.includes(id);
  const away = !left && !player.connected;
  const opens = away || player.canFree; // online the host can free any seat between two games
  const who = html`<strong dir="auto">${name}</strong>${note && html`<small>${note}</small>`}`;
  const classes = ['score', long && 'long', folds && 'folds', !played && 'sat-out', best && 'best', id === state.you && 'mine'];
  return html`
    <li class=${classes.filter(Boolean).join(' ')}>
      <${Cup} player=${player} class=${left || away ? 'away' : ''} />
      ${opens
        ? html`<button type="button" class="who" onClick=${() => openSheet({ name: 'away', id })}>${who}</button>`
        : html`<span class="who">${who}</span>`}
      ${folds && html`<button type="button" class="unfold" aria-expanded=${open ? 'true' : 'false'} onClick=${() => setOpen(!open)}><span>${t.over.tiles(rack.length)}</span></button>`}
      ${played && html`
        ${(!folds || open) && html`<span class="left-over">${rack.length ? rack.map((tile) => html`<${Tile} id=${tile} />`) : html`<small>${t.over.noTiles}</small>`}</span>`}
        <span class="delta"><span class="offscreen">${t.over.thisGame} </span>${signed(state.result.deltas[id] ?? 0)}</span>`}
      <span class="points-now">${player.score !== null && html`<span class="offscreen">${t.over.totalPoints} </span>${signed(player.score)}`}</span>
      <span class="wins">${player.wins !== null && html`<span class="offscreen">${t.over.gamesWon} </span>${player.wins}`}</span>
    </li>`;
}

/** Who won this game and how. */
function gameEnd({ result, match, you }) {
  const who = result.winnerId === you ? null : result.names[result.winnerId];
  if (result.reason === 'out') return { title: t.over.calls(who), line: t.over.winsOf({ who, game: match.game, games: match.games }) };
  const why = pileRanOutWords(result, you);
  return { title: t.over.wins(who, match.game), line: result.deltas[result.winnerId] > 0 ? `${why} ${t.over.difference}` : why };
}

/** After the last game: who won the match and why. */
function matchEnd(state) {
  const { match, result } = state;
  const winners = result.standings.filter(({ id }) => match.winnerIds.includes(id));
  const [first] = winners;
  const { wins: won } = first;
  const { games } = match;

  if (winners.length > 1) {
    const mine = winners.some((p) => p.id === state.you);
    const names = winners.filter((p) => p.id !== state.you).map((p) => p.name);
    return { winners, title: t.over.shareWin(mine, names), line: t.over.shareWinLine({ mine, won, games }) };
  }
  const who = first.id === state.you ? null : first.name;
  const most = result.standings.some((p) => p !== first && p.wins === won);
  const title = t.over.winsMatch(who);
  const out = result.reason === 'out';
  if (out && result.winnerId === first.id) return { winners, title, line: t.over.calledAndWon({ who, won, games, most }) };
  const last = out
    ? t.over.calledLast(result.winnerId === state.you ? null : result.names[result.winnerId])
    : pileRanOutWords(result, state.you, true);
  return { winners, title, line: `${t.over.wonGames({ who, won, games, most })} ${last}` };
}

const namesOf = (some) => some.map((p) => p.name);

/** What everyone is waiting for before the next deal. */
function Waiting({ view }) {
  const { state } = view;
  const { match, result, autoDealAt } = state;
  const clock = useClock({ endsAt: autoDealAt, seconds: 60 }, view);
  const me = players.me(state);
  const here = players.here(state);
  const next = nextGame(match);
  const say = (status, more) => html`<p class="why" role="status">${status}</p>${more && html`<p class="why">${more}</p>`}`;

  if (state.players.length === 1) return say(t.over.allLeft(state.code));
  if (here.length < 2) return say(t.over.waitingForOne);
  if (clock) {
    const missing = state.players.filter((p) => !p.connected && !p.ready);
    const awaited = missing.filter((p) => result.order.includes(p.id)); // whoever sat this game out isn't waited for
    return say(t.over.waitingBack(namesOf(awaited)), t.over.startsWithout({ time: clock.text, next, names: namesOf(missing) }));
  }
  const waiting = here.filter((p) => !p.ready && p !== me);
  const ready = here.filter((p) => p.ready).length;
  const readyWords = match.over ? t.over.readyAgain(ready, here.length) : t.over.readyNext({ next, ready, here: here.length });
  return say(me.ready && waiting.length ? t.over.waitingFor(namesOf(waiting)) : readyWords, awayWords(state));
}

/** The way to the next game: everyone says when they are ready, or the host starts it. */
function NextWithFriends({ game, openSheet }) {
  const { state, line } = game.view;
  const { match } = state;
  const { ready } = players.me(state);
  const settled = useSettled(ready, 500);
  const up = line === 'up';

  /** The second tap of a double tap would take the first one back. */
  function pressReady() {
    if (!ready || settled) game.ready(!ready);
  }

  return html`
    <div class="stack bottom">
      <${Waiting} view=${game.view} />
      <${Button} kind=${ready ? 'soft' : 'gold'} class="tall" icon=${ready ? 'check' : undefined} disabled=${!up}
        aria-pressed=${ready ? 'true' : 'false'} onClick=${pressReady}>${match.over ? t.over.playAgain : t.over.ready}<//>
      <div class="pair">
        ${players.iLead(state) && html`<${Button} disabled=${players.here(state).length < 2 || !up}
          onClick=${match.over ? () => openSheet({ name: 'again' }) : game.start}>${t.over.startNow}<//>`}
        <${Button} onClick=${() => openSheet({ name: 'leave' })}>${t.over.leave}<//>
      </div>
    </div>`;
}

/** Bots are always ready. The menu has their number and how well they play. */
const NextWithBots = ({ game, openSheet }) => html`
  <div class="stack bottom">
    <${Button} kind="gold" class="tall" disabled=${game.view.line !== 'up'} onClick=${game.start}>
      ${game.view.state.match.over ? t.over.playAgain : t.over.playNext(nextGame(game.view.state.match))}<//>
    <div class="pair">
      <${Button} onClick=${() => openSheet({ name: 'menu' })}>${t.settings.title}<//>
      <${Button} onClick=${() => openSheet({ name: 'leave' })}>${t.over.leave}<//>
    </div>
  </div>`;

export function Over({ game, openSheet }) {
  const { state, level } = game.view;
  const { result, match } = state;
  const title = useTitle();
  const scores = useRef(null);
  const room = useRoom(scores);
  const rows = scoreRows(state);
  const large = useMedia('(min-width: 700px) and (min-height: 600px)');
  const tall = useMedia('(min-height: 850px)');
  const settled = useSettled('over', 1000); // a tap meant for the game may still be on its way
  const end = match.over
    ? matchEnd(state)
    : { ...gameEnd(state), winners: [players.get(state, result.winnerId) ?? { name: result.names[result.winnerId], cup: result.cups[result.winnerId] }] };

  return html`
    <main class="page split over">
      <div class="hero">
        ${end.winners.length === 1 && STRAY.map(([id, spot]) => html`<${Tile} id=${id} class="stray ${spot}" aria-hidden="true" />`)}
        <button type="button" class="round" aria-label=${t.common.menu} inert=${!settled} onClick=${() => openSheet({ name: 'menu' })}><${Icon} name="menu" /></button>
        <div class="winners">${end.winners.map((p) => html`<${Cup} player=${p} class="winner" />`)}</div>
        <h1 ref=${title} tabindex="-1">${end.title}</h1>
        <p>${end.line}</p>
      </div>
      <div class="side" inert=${!settled}>
        <div class="score-head"><span>${match.over ? t.over.afterAll(match.games) : gameWords(match)}</span>
          <span aria-hidden="true">${t.over.thisGame}</span><span aria-hidden="true">${t.over.totalPoints}</span><span aria-hidden="true">${t.over.gamesWon}</span></div>
        <ul class="scores" ref=${scores}>
          ${rows.map((row) => html`<${Row} key=${row.id} row=${row} state=${state} room=${room} roomy=${large && (tall || rows.length < 5)} openSheet=${openSheet} />`)}
          <li class="jokers"><${Tile} id="J" aria-hidden="true" />${t.over.jokers(jokerPlaces(state))}</li>
        </ul>
        <${level ? NextWithBots : NextWithFriends} game=${game} openSheet=${openSheet} />
      </div>
    </main>`;
}
