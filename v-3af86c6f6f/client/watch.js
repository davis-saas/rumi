// Joined mid-game: watch the table until the next deal.

import { html, useRef } from '../vendor/preact.js';
import { friendRing } from './changes.js';
import { MoreTable, TableSets, useFollow } from './cloth.js';
import { Flip } from './flip.js';
import { t } from './language.js';
import { tableLayout } from './layout.js';
import { Button, Cup, Icon, Notices, useClock, useMedia, useSize, useTitle } from './parts.js';
import { unfinishedNote } from './turn.js';
import { deckOf, nextGame, players, seatWords, stuckWords } from './words.js';

function MiniPlayer({ player, view, openSheet }) {
  const { state } = view;
  const theirs = state.turn.playerId === player.id;
  const clock = useClock(theirs ? state.turn : null, view);
  const me = player.id === state.you;
  const inside = html`
    <${Cup} player=${player} left=${theirs ? clock?.left ?? 1 : null} class=${player.connected ? '' : 'away'} />
    <strong dir="auto">${me ? t.common.you : player.name}</strong><small>${seatWords(player)}</small>`;
  return player.connected && !player.canFree
    ? html`<div class="mini" data-cup=${player.id}>${inside}</div>`
    : html`<button type="button" class="mini" data-cup=${player.id} onClick=${() => openSheet({ name: 'away', id: player.id })}>${inside}</button>`;
}

export function Watch({ game, openSheet }) {
  const { state, turns, activity } = game.view;
  const title = useTitle();
  const root = useRef(null);
  const area = useRef(null);
  const size = useSize(area);
  const big = useMedia('(min-width: 760px)');
  const next = nextGame(state.match);
  const me = players.me(state);
  const actor = players.get(state, state.turn.playerId);
  const sets = state.draft ?? state.board;
  const layout = tableLayout({
    width: size.width, height: size.height, max: big ? 44 : 32, min: 20,
    sets: sets.map((s) => ({ count: s.tiles.length, note: unfinishedNote(s.tiles) })),
  });
  useFollow(area, sets, { above: 6, below: 48 });
  const here = players.here(state).length;
  const deck = deckOf(Math.max(2, here));

  return html`
    <main class="page split watch" ref=${root}>
      <div class="stage">
        <div class="watch-card">
          <div class="watch-head"><strong>${stuckWords(state) ?? (activity?.() ?? t.activity.turn(actor?.name ?? t.common.someone))}</strong><span><${Icon} name="eye" />${t.watch.live}</span></div>
          <div class="spot"><${Notices} game=${game} /></div>
          <div class="scroller ${layout.scrolls ? 'scrolls' : ''}" ref=${area}>
            ${sets.length === 0 && html`<p class="bare">${t.play.empty}</p>`}
            <${Flip} root=${root} calm entrance=${() => root.current.querySelector(`[data-cup="${state.turn.playerId}"] .cup`)}>
              <${TableSets} sets=${sets} layout=${layout} width=${size.width} ring=${friendRing(state, turns)} />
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
          <h1 ref=${title} tabindex="-1">${t.watch.title(me.name, next)}</h1>
          <p>${t.watch.line(state.match.game)}</p>
        </div>
        ${here > 4 && html`<p class="note">${t.watch.moreTiles({ here, next, n: deck.tiles, jokers: deck.jokers })}</p>`}
        <div class="pair bottom">
          <${Button} icon="menu" onClick=${() => openSheet({ name: 'menu' })}>${t.common.menu}<//>
          <${Button} onClick=${() => openSheet({ name: 'leave' })}>${t.common.leaveTable}<//>
        </div>
      </div>
    </main>`;
}
