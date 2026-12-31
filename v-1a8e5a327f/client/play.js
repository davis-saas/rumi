// The game itself: the live table, my rack and the one big button.

import { html, useEffect, useLayoutEffect, useMemo, useRef, useState } from '../vendor/preact.js';
import { friendRing } from './changes.js';
import { MoreTable, TableSets, useFollow } from './cloth.js';
import { attachDrag } from './drag.js';
import { Flip } from './flip.js';
import { t } from './language.js';
import { rackLayout, tableLayout } from './layout.js';
import { Button, Cup, Icon, Notices, useClock, useMedia, useSettled, useSize, useTitle, useWide } from './parts.js';
import { Rack, rackGrid } from './rackview.js';
import { findTarget } from './targets.js';
import {
  mainAction, mayJoin, mayLay, mayMove, mayReturn, noteOn, playedTiles, readyPlan, turnStatus, unfinishedNote, welcomes,
} from './turn.js';
import { gameWords, myTurnWords, players, seatWords, stuckWords, theirTurnWords } from './words.js';

const NONE = new Set();
const TURN_SETTLES = 600; // ms after a turn begins or ends before the main button works again

export function Play({ game, openSheet }) {
  const { state, turn, turns, order, armed, busy, line, activity } = game.view;
  const mine = turn !== null;
  const wide = useWide();
  const sideways = useMedia('(max-height: 599.98px) and (orientation: landscape)');
  const mouse = useMedia('(hover: hover) and (pointer: fine)');
  const keys = wide || (sideways && mouse); // a low window on a computer names the keys too

  const root = useRef(null);
  const title = useTitle();
  const cloth = useRef(null);
  const scroller = useRef(null);
  const rack = useRef(null);
  const rackBox = useRef(null);
  const origins = useRef(new Map());
  const table = useSize(scroller);
  const shelf = useSize(rackBox);

  const [drag, setDrag] = useState(null); // { tiles, target } while tiles are held
  const [selected, setSelected] = useState(NONE);
  const [cursor, setCursor] = useState({ rack: null, table: null });

  const sets = mine ? turn.sets : state.draft ?? state.board;
  const played = useMemo(() => new Set(mine ? playedTiles(turn) : []), [turn]);
  const hand = useMemo(() => order.filter((id) => !played.has(id)), [order, played]);
  const board = useMemo(() => new Set(state.board.flatMap((s) => s.tiles)), [state.board]);
  const actor = players.get(state, state.turn.playerId);
  const status = useMemo(() => (mine ? turnStatus(turn) : null), [turn]);
  const noteFor = (set) => (mine ? noteOn(status, set) : unfinishedNote(set.tiles));

  // Sizes. The rack is laid out for every tile held when the turn began, so it doesn't jump while playing.
  const screenHeight = window.innerHeight;
  const upright = screenHeight < 520 ? Math.max(116, screenHeight * 0.26) : Math.max(170, screenHeight * 0.24);
  const grid = rackGrid(rackLayout({
    width: shelf.width,
    height: sideways ? Math.max(108, screenHeight * 0.24) : wide ? Math.max(200, screenHeight * 0.25) : upright,
    count: order.length,
    max: wide || (shelf.width > 600 && !sideways) ? 62 : 46,
  }));
  // My turn keeps room below the sets for "new set"; the others' turns keep room above for what they do.
  const room = wide ? { above: 60, below: 60 } : sideways ? { above: 40, below: 40 } : { above: 42, below: 48 };
  const reserve = mine ? room.below : room.above;
  const layout = tableLayout({
    width: table.width,
    height: table.height - reserve,
    max: wide ? 56 : sideways ? 36 : table.width > 600 ? 48 : 40,
    sets: sets.map((s) => ({ count: s.tiles.length, note: noteFor(s) })),
  });
  // On a full table a notice would lie on the first row, just when I start to read it. Then it goes above the cloth.
  const crowded = mine && !sideways && layout.spare / 2 < (wide ? 60 : 46);
  useFollow(scroller, sets, mine ? { above: 12, below: reserve } : { above: reserve + 4, below: 48 }, !mine);

  // Forget selected tiles that are no longer mine to move.
  const usable = new Set([...hand, ...(mine ? sets.flatMap((s) => s.tiles) : [])]);
  const chosen = drag || [...selected].some((id) => !usable.has(id)) ? NONE : selected;
  // Whatever changes the table in my turn, and its end, lets go of them. What is picked while waiting stays picked.
  useLayoutEffect(() => (mine ? () => setSelected(NONE) : undefined), [turn?.sets]);

  const held = drag?.tiles ?? [];
  const target = drag?.target ?? null;
  const moving = held.length ? held : [...chosen];
  const fits = useMemo(() => {
    if (!mine || moving.length === 0) return NONE;
    const gone = new Set(moving);
    const open = sets.filter((s) => !s.tiles.some((id) => gone.has(id)) && welcomes(turn, s, moving));
    return new Set(open.map((s) => s.id));
  }, [turn, moving.join()]);

  // Everything the pointer code needs, always from the latest render.
  const now = useRef(null);
  now.current = { game, turn, hand, chosen, drag, grid, layout, mine };

  // ---- moving tiles ----

  function inOrder(ids) {
    const all = [...hand, ...sets.flatMap((s) => s.tiles)];
    return [...ids].sort((a, b) => all.indexOf(a) - all.indexOf(b));
  }

  /** Carries out a drop or a tap. Works for my turn and for arranging the rack in between. */
  function put(tiles, to) {
    const { game: g, turn: t } = now.current;
    if (to.kind === 'no') return g.refuse(to.why);
    if (to.kind === 'rack') {
      if (t && tiles.some((id) => !now.current.hand.includes(id))) g.move(tiles, { kind: 'rack' });
      return g.arrange(tiles, to.index);
    }
    if (!mayLay(t, tiles)) return g.refuse('FIRST_MOVE_JOKER');
    return g.move(tiles, to);
  }
  const actions = useRef(null);
  actions.current = { inOrder, put };

  /** Where the held tiles would land. Reads only refs, so the pointer code can keep one copy of it. */
  function targetAt(point) {
    const { drag: current, turn: t, hand: h, grid: g, layout: l } = now.current;
    if (!current) return null;
    if (!t && current.tiles.some((id) => !h.includes(id))) return null; // a table tile, still held when my time ran out
    return findTarget(point, {
      cloth: cloth.current, scroller: scroller.current, rack: rack.current, turn: t, tiles: current.tiles,
      grid: g, staying: h.filter((id) => !current.tiles.includes(id)).length, tileWidth: l.tile,
    });
  }

  useEffect(() => attachDrag(root.current, {
    scroller: () => scroller.current,
    begin(id) {
      const { turn: t, chosen: picked, game: g } = now.current;
      if (t && !mayMove(t, id)) { g.refuse('FIRST_MOVE'); return null; }
      const tiles = picked.has(id) ? actions.current.inOrder(picked) : [id];
      if (picked.has(id)) setSelected(NONE); // else they stay, for a tap that slipped
      setDrag({ tiles, target: null });
      return tiles;
    },
    over(point) {
      const current = now.current.drag;
      const next = targetAt(point);
      if (current && JSON.stringify(next) !== JSON.stringify(current.target)) setDrag({ ...current, target: next });
    },
    drop(point, from) {
      const current = now.current.drag;
      const to = targetAt(point);
      origins.current = from;
      setDrag(null);
      if (current && to) actions.current.put(current.tiles, to);
    },
    cancel(from) {
      origins.current = from;
      setDrag(null);
    },
  }), []);

  // ---- tapping and keys ----

  const toggle = (id) => setSelected((old) => {
    const next = new Set(old);
    if (!next.delete(id)) next.add(id);
    return next;
  });
  function place(to) {
    put(inOrder(chosen), to);
    setSelected(NONE);
  }

  function tapRackTile(id) {
    if (mine || chosen.size === 0 || chosen.has(id)) return toggle(id);
    // Between turns, the second tap says where the first tile should go.
    const [from] = chosen;
    const rest = hand.filter((t) => t !== from);
    const after = hand.indexOf(from) < hand.indexOf(id) ? 1 : 0;
    return place({ kind: 'rack', index: rest.indexOf(id) + after });
  }

  function tapTableTile(id, event) {
    if (chosen.has(id)) return toggle(id);
    const set = sets.find((s) => s.tiles.includes(id));
    const at = set.tiles.indexOf(id);
    // On a finished set that has no place for the picked tiles, this one is wanted as well.
    const wanted = mayMove(turn, id) && !fits.has(set.id) && !noteFor(set);
    if (chosen.size > 0 && !wanted && !set.tiles.some((t) => chosen.has(t))) {
      const box = event.currentTarget.getBoundingClientRect();
      const after = event.detail === 0 ? at > 0 : event.clientX > box.left + box.width / 2;
      return tapSet(set.id, at + (after ? 1 : 0));
    }
    if (!mayMove(turn, id)) return game.refuse('FIRST_MOVE');
    return toggle(id);
  }

  function tapSet(id, index) {
    if (chosen.size === 0) return undefined;
    if (!mayJoin(turn, id)) return game.refuse('FIRST_MOVE');
    const set = sets.find((s) => s.id === id);
    return place({ kind: 'set', id, index: index ?? set.tiles.length });
  }

  function tapCloth() {
    if (chosen.size === 0) return;
    if (!mine) game.refuse('NOT_YOUR_TURN');
    else place({ kind: 'new' });
  }

  function tapRack() {
    if (chosen.size === 0) return;
    if ([...chosen].some((id) => !hand.includes(id))) {
      if (mayReturn(turn, [...chosen])) game.move(inOrder(chosen), { kind: 'rack' });
      else game.refuse('TABLE_TILE');
    }
    setSelected(NONE);
  }

  const action = mine ? mainAction(turn, state.poolCount) : null;
  const plan = mine ? null : readyPlan(hand, players.me(state).opened);
  // The main button changes its meaning with the turn, maybe with a thumb already on its way to it.
  const settled = useSettled(mine && state.turn.n, TURN_SETTLES);
  const canFinish = mine && settled && action.enabled && !busy && line === 'up';
  const canArm = !mine && settled && plan.playable;

  useKeptFocus(root, title, canFinish || canArm);
  useSecondTaps(root, turn?.sets);
  useKeys({
    root, hand, game, holding: drag !== null,
    mainKey: canFinish ? t.play.keys[action.does] : null,
    toHand: tapRack,
    clear: () => setSelected(NONE),
  });

  // The first tile in the rack and on the table can be reached with Tab; arrows do the rest.
  const cursors = {
    rack: hand.includes(cursor.rack) ? cursor.rack : hand[0],
    table: board.has(cursor.table) || played.has(cursor.table) ? cursor.table : sets[0]?.tiles[0],
  };
  useEffect(() => {
    root.current.addEventListener('focusin', ({ target }) => {
      const id = target.dataset.tile;
      if (!id) return;
      const where = target.closest('.rack') ? 'rack' : 'table';
      setCursor((old) => (old[where] === id ? old : { ...old, [where]: id }));
    });
  }, []);
  /** For a button that is about to go, so that the keyboard keeps its place. */
  const toRack = (event) => {
    if (event.detail === 0) root.current.querySelector('.rack button[data-tile]:not(.selected)')?.focus();
  };

  const words = mine ? myTurnWords(turn, state.poolCount, chosen.size, state.turn.lastPass) : theirTurnWords(state, hand, armed);
  const stuck = mine ? null : stuckWords(state);
  if (stuck) Object.assign(words, { line: stuck, check: false });
  const hands = mine && {
    held: new Set(held), target, fits, selected: chosen, cursor: cursors.table,
    open: (id) => mayJoin(turn, id), onTile: tapTableTile, onSet: tapSet,
  };
  const adrift = new Set(mine ? sets.filter((s) => status.freeJokers.includes(s.id)).flatMap((s) => s.tiles) : []);
  const byFriends = useMemo(() => friendRing(state, turns), [state, turns]);
  function ring(id) {
    if (played.has(id)) return 'placed';
    if (id[0] === 'J' && adrift.has(id)) return 'adrift';
    return status?.changed ? '' : byFriends(id);
  }
  const latest = state.events[state.events.length - 1];
  const mover = latest?.kind === 'played' ? latest.playerId : state.turn.playerId;
  const entrance = (el) => root.current.querySelector(el.closest('.rack') ? '[data-pool]' : `[data-cup="${mover}"] .cup`);

  return html`
    <main class="play ${mine ? 'mine' : 'theirs'} ${drag ? 'holding' : ''}" ref=${root}>
      <${Flip} root=${root} origins=${origins.current} entrance=${entrance} calm=${!mine} settle="${table.width} ${shelf.width} ${screenHeight}">
        <${Friends} view=${game.view} openSheet=${openSheet} />
        <section class="cloth" ref=${cloth} aria-label=${t.play.table} onClick=${tapCloth}>
          <div class="spot ${crowded ? 'above' : ''}">
            <${Notices} game=${game} />
            ${activity && !mine && html`<span class="tag cup-${actor?.cup}">${activity()}</span>`}
          </div>
          <div class="scroller ${layout.scrolls ? 'scrolls' : ''}" ref=${scroller} style=${{ '--reserve': `${reserve}px` }}>
            ${sets.length === 0 && html`<p class="bare">${mine ? t.play.emptyMine : t.play.empty}</p>`}
            <${TableSets} sets=${sets} layout=${layout} width=${table.width} ring=${ring} hands=${hands || null} noteFor=${noteFor} />
          </div>
          ${layout.scrolls && html`<${KeepPlace} scroller=${scroller} mine=${mine} room=${room.above} />`}
          ${layout.scrolls && !drag && html`<${MoreTable} scroller=${scroller} sets=${sets} />`}
          ${mine && (drag || chosen.size > 0) && html`
            <button type="button" class="new-set ${target?.kind === 'new' ? 'target' : ''}" onClick=${(e) => { e.stopPropagation(); toRack(e); tapCloth(); }}>
              ${drag ? t.play.dropNew : t.play.makeNew}</button>`}
        </section>
        <section class="panel">
          <${TurnBar} title=${title} view=${game.view} mine=${mine} words=${words} warn=${mine && chosen.size === 0 && status.unfinished.length > 0} />
          <div class="rack-box" ref=${rackBox}>
            <div ref=${rack}>
              <${Rack} grid=${grid} hand=${hand} held=${held} target=${target} selected=${chosen} fresh=${new Set(state.drew)}
                cursor=${cursors.rack} armed=${armed} opened=${players.me(state).opened} onTile=${tapRackTile} onEmpty=${tapRack}
                onLay=${mine && !drag && chosen.size === 0 ? (tiles, e) => { toRack(e); game.lay(tiles); } : null} />
            </div>
          </div>
          <div class="actions ${status?.changed || turn?.past.length ? 'changed' : ''}">
            ${mine && html`<${Button} icon="undo" class="undo" aria-label=${t.play.undo} disabled=${turn.past.length === 0}
              onClick=${(e) => { if (turn.past.length === 1) toRack(e); game.undo(); }}>${t.play.undo}${keys && html`<kbd aria-hidden="true">${t.play.keys.undo}</kbd>`}<//>`}
            <${Button} icon="sort" class="sort" aria-label=${t.play.sort} onClick=${game.sort}>${t.play.sort}${keys && html`<kbd aria-hidden="true">${t.play.keys.sort}</kbd>`}<//>
            ${mine && (status.changed || turn.past.length > 0) && html`<${Button} class="back" disabled=${!status.changed} onClick=${(e) => { toRack(e); game.putBack(); }}>${t.play.putBack}${keys && html`<kbd aria-hidden="true">${t.play.keys.putBack}</kbd>`}<//>`}
            ${mine
              ? html`<${Button} kind=${canFinish ? 'gold' : 'off'} class="main" disabled=${!canFinish} aria-describedby="turn-line" onClick=${game.finish}>
                  ${t.play.main[action.does]}${keys && html`<kbd aria-hidden="true">${t.play.keys[action.does]}</kbd>`}<//>`
              : armed
                ? html`<${Button} class="main" icon="check" aria-pressed="true" onClick=${() => game.arm(false)}>${t.play.playingNext}<//>`
                : html`<${Button} kind=${canArm ? 'gold' : 'off'} class="main" disabled=${!canArm} aria-describedby="turn-line"
                    onClick=${() => game.arm(true)}>${sideways ? t.play.playNextShort : t.play.playNext}<//>`}
          </div>
        </section>
      <//>
    </main>`;
}

/** The room above the sets goes when my turn begins. On a full table the sets stay where a finger may be about to tap. */
function KeepPlace({ scroller, mine, room }) {
  const waited = useRef(false);
  useLayoutEffect(() => {
    if (mine && waited.current) scroller.current.scrollTop -= room;
    waited.current = !mine;
  }, [mine]);
  return null;
}

/** Everyone else, in the order they play after me. */
function Friends({ view, openSheet }) {
  const { state, level } = view;
  const start = state.order.indexOf(state.you);
  const others = [...state.order.slice(start + 1), ...state.order.slice(0, start)].map((id) => players.get(state, id));
  const waiting = state.players.filter((p) => !p.inRound);
  const all = [...others, ...waiting].filter(Boolean);
  return html`
    <header class="friends ${all.length > 3 ? 'many' : all.length === 3 ? 'three' : ''}">
      <ul>${all.map((p) => html`<li key=${p.id}><${Friend} player=${p} view=${view} openSheet=${openSheet} /></li>`)}</ul>
      <div class="table-info">
        <button type="button" class="menu-button" aria-label=${level ? t.common.menu : t.play.menuTable(state.code)} onClick=${() => openSheet({ name: 'menu' })}>
          <${Icon} name="menu" /><span>${level ? t.common.menu : t.common.table(state.code)}</span></button>
        <span class="which-game">${gameWords(state.match)}</span>
        <span data-pool><span class="roomy">${t.play.pile(state.poolCount)}</span><span class="tight">${t.play.pileShort(state.poolCount)}</span></span>
      </div>
    </header>`;
}

function Friend({ player, view, openSheet }) {
  const { turn } = view.state;
  const theirs = turn.playerId === player.id;
  const clock = useClock(theirs ? turn : null, view);
  const inside = html`
    <${Cup} player=${player} left=${theirs ? clock?.left ?? 1 : null} class=${player.connected ? '' : 'away'} />
    <span class="friend-words"><strong dir="auto">${player.name}</strong><small>${seatWords(player)}</small></span>`;
  return player.connected && !player.canFree
    ? html`<div class="friend" data-cup=${player.id}>${inside}</div>`
    : html`<button type="button" class="friend" data-cup=${player.id} onClick=${() => openSheet({ name: 'away', id: player.id })}>${inside}</button>`;
}

function TurnBar({ title, view, mine, words, warn }) {
  const clock = useClock(mine ? view.state.turn : null, view);
  const low = clock?.low;
  return html`
    <div class="turn-bar">
      <div class="timer ${clock ? '' : 'idle'} ${low ? 'low' : ''}"><span style=${{ transform: `scaleX(${clock?.left ?? 0})` }} /></div>
      <h1 ref=${title} tabindex="-1" aria-live="polite">${words.title}</h1>
      ${clock && html`<span class="clock ${low ? 'low' : ''}" role="timer">${clock.text}</span>`}
      <span class="offscreen" aria-live="polite">${low ? t.play.tenSeconds : ''}</span>
      <p class="turn-line ${warn ? 'warn' : ''}" id="turn-line" aria-live="polite">${words.check && html`<${Icon} name="check" />`}${words.line}</p>
    </div>`;
}

/**
 * A button that is switched off loses the focus, and Tab would then leave the page. For whoever presses the main button
 * with a key, the title keeps the focus until that button works again. `works`: whether it does.
 */
function useKeptFocus(root, title, works) {
  const kept = useRef(false);
  useLayoutEffect(() => {
    const main = root.current.querySelector('.actions .main');
    if (!works) {
      kept.current = document.activeElement === main && main.matches(':focus-visible');
      if (kept.current) title.current.focus({ preventScroll: true });
    } else if (kept.current && document.activeElement === title.current) main.focus({ preventScroll: true });
  }, [works]);
}

const DOUBLE_TAP = 400; // ms
const SAME_PLACE = 24; // px

/**
 * The second half of a double tap only counts on the same button, and only if that still looks the same. Anything
 * else has just come under the finger: a button that was not there before, or a tile that was just laid.
 */
function useSecondTaps(root, sets) {
  const table = useRef(null);
  table.current = sets;
  useEffect(() => {
    let last = {};
    root.current.addEventListener('click', (event) => {
      if (event.detail === 0) return; // a key
      const button = event.target.closest('button:not([data-tile])');
      const tap = { at: event.timeStamp, x: event.clientX, y: event.clientY, button, looks: button?.className, table: table.current };
      const again = tap.at - last.at < DOUBLE_TAP && Math.hypot(tap.x - last.x, tap.y - last.y) < SAME_PLACE;
      const same = button ? button === last.button && tap.looks === last.looks : tap.table === last.table;
      if (again && !same) event.stopPropagation();
      last = tap;
    }, true);
  }, []);
}

const ARROWS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

/** The nearest tile in a direction, judged by where tiles are on screen. */
function neighbour(root, from, [dx, dy]) {
  const here = from.getBoundingClientRect();
  let best = null;
  let bestScore = Infinity;
  for (const el of root.querySelectorAll('button[data-tile]')) {
    if (el === from) continue;
    const box = el.getBoundingClientRect();
    const x = (box.left + box.right - here.left - here.right) / 2;
    const y = (box.top + box.bottom - here.top - here.bottom) / 2;
    const along = dx ? x * dx : y * dy;
    const across = Math.abs(dx ? y : x);
    if (along < 4 || (dx && across > here.height / 2)) continue;
    const score = dx ? along + across : along * 3 + across;
    if (score < bestScore) { best = el; bestScore = score; }
  }
  return best;
}

/** The letters work wherever the focus is. Space and Enter only press what has the focus. */
function useKeys({ root, ...rest }) {
  const latest = useRef(null);
  latest.current = rest;
  useLayoutEffect(() => {
    function onKey(event) {
      const k = latest.current;
      if (event.altKey || k.holding || document.querySelector('dialog[open]')) return;
      // On a Greek or Russian keyboard the key itself has to say which letter it is.
      const letter = /^[a-z]$/i.test(event.key) ? event.key.toUpperCase() : event.code.replace('Key', '');
      if (event.ctrlKey || event.metaKey) {
        if (letter !== 'Z' || event.shiftKey) return;
        event.preventDefault();
        if (!event.repeat) k.game.undo();
        return;
      }
      const tile = event.target.closest?.('button[data-tile]');
      if (ARROWS[event.key]) {
        const from = tile ?? root.current.querySelector('.rack button[data-tile]');
        if (!from) return;
        event.preventDefault();
        if (event.shiftKey && tile?.closest('.rack') && event.key.match(/Left|Right/)) {
          const id = tile.dataset.tile;
          const index = k.hand.indexOf(id) + (event.key === 'ArrowRight' ? 1 : -1);
          if (index >= 0 && index < k.hand.length) k.game.arrange([id], index);
        } else (tile ? neighbour(root.current, from, ARROWS[event.key]) : from)?.focus();
        return;
      }
      if (event.repeat) return;
      if (event.key === 'Escape') k.clear();
      else if (event.key === 'Backspace') k.toHand();
      else if (letter === t.play.keys.undo) k.game.undo();
      else if (letter === t.play.keys.sort) k.game.sort();
      else if (letter === t.play.keys.putBack) k.game.putBack();
      else if (letter === k.mainKey) k.game.finish();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}
