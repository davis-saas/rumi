// Joined mid-game: watch the table until the next deal.

import { html, useRef } from '../vendor/preact.js';
import { MoreTable, TableSets, friendRing, useFollow } from './cloth.js';
import { Flip } from './flip.js';
import { tableLayout } from './layout.js';
import { Button, Cup, Icon, Notices, useClock, useMedia, useSize, useTitle } from './parts.js';
import { unfinishedNote } from './turn.js';
import { deckWords, nextGameWords, players, seatWords, stuckWords } from './words.js';

function MiniPlayer({ player, view, openSheet }) {
  const { state } = view;
  const theirs = state.turn.playerId === player.id;
  const clock = useClock(theirs ? state.turn : null, view);
  const me = player.id === state.you;
  const inside = html`
    <${Cup} player=${player} left=${theirs ? clock?.left ?? 1 : null} class=${player.connected ? '' : 'away'} />
    <strong dir="auto">${me ? 'You' : player.name}</strong><small>${seatWords(player)}</small>`;
  return player.connected && !player.canFree
    ? html`<div class="mini" data-cup=${player.id}>${inside}</div>`
    : html`<button type="button" class="mini" data-cup=${player.id} onClick=${() => openSheet({ name: 'away', id: player.id })}>${inside}</button>`;
}

export function Watch({ game, openSheet }) {
  const { state, activity } = game.view;
  const title = useTitle();
  const root = useRef(null);
  const area = useRef(null);
  const size = useSize(area);
  const big = useMedia('(min-width: 760px)');
  const next = nextGameWords(state.match);
  const me = players.me(state);
  const actor = players.get(state, state.turn.playerId);
  const sets = state.draft ?? state.board;
  const layout = tableLayout({
    width: size.width, height: size.height, max: big ? 44 : 32, min: 20,
    sets: sets.map((s) => ({ count: s.tiles.length, note: unfinishedNote(s.tiles) })),
  });
  useFollow(area, sets, { above: 6, below: 48 });
  const here = players.here(state).length;
  const deck = deckWords(Math.max(2, here));

  return html`
    <main class="page split watch" ref=${root}>
      <div class="stage">
        <div class="watch-card">
          <div class="watch-head"><strong>${stuckWords(state) ?? (activity || `${actor?.name}’s turn`)}</strong><span><${Icon} name="eye" />Watching live</span></div>
          <div class="spot"><${Notices} game=${game} /></div>
          <div class="scroller ${layout.scrolls ? 'scrolls' : ''}" ref=${area}>
            ${sets.length === 0 && html`<p class="bare">Nothing on the table yet.</p>`}
            <${Flip} root=${root} entrance=${() => root.current.querySelector(`[data-cup="${state.turn.playerId}"] .cup`)}>
              <${TableSets} sets=${sets} layout=${layout} width=${size.width} ring=${friendRing(state)} />
            <//>
          </div>
          ${layout.scrolls && html`<${MoreTable} scroller=${area} sets=${sets} />`}
        </div>
        <div class="minis">
          ${state.players.map((p) => html`<${MiniPlayer} key=${p.id} player=${p} view=${game.view} openSheet=${openSheet} />`)}
        </div>
      </div>
      <div class="side">
        <div class="watch-words">
          <h1 ref=${title} tabindex="-1">You’re in, ${me.name}.<br />You play from ${next.replace(' ', '\u00a0')}.</h1>
          <p>Game ${state.match.game} has already started. Watch the table until it ends. Everyone’s tiles stay hidden.</p>
        </div>
        ${here > 4 && html`<p class="note">With ${here} at the table, ${next} uses more tiles: ${deck.tiles}, with ${deck.jokers} jokers.</p>`}
        <div class="pair bottom">
          <${Button} icon="menu" onClick=${() => openSheet({ name: 'menu' })}>Menu<//>
          <${Button} onClick=${() => openSheet({ name: 'leave' })}>Leave the table<//>
        </div>
      </div>
    </main>`;
}
