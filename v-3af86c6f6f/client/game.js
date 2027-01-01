// The browser's side of the game: what the server last said, the player's own draft, and every action.
// The screens read `game.view` and call the actions; nothing here touches the page itself.

import { AWAY_TURN } from '../shared/table.js';
import { secureToken } from '../table/random.js';
import { turnsSince } from './changes.js';
import { chime, tap } from './device.js';
import { setLanguage, t } from './language.js';
import { memory } from './memory.js';
import { createLine } from './net.js';
import { online, startAddress, tableAddress } from './place.js';
import { arrange, moveInRack, nextSort } from './rack.js';
import {
  isMyTurn, layReady, laySets, mainAction, moveTiles, playedTiles, putBack, readyPlan, sameSets, syncTurn, undo,
} from './turn.js';
import { createWay } from './way.js';
import { LEVELS, activityText, errorText, eventText, players } from './words.js';

const HOME = {
  place: 'home', // 'home' | 'returning' | 'seated' | 'leaving' | 'closed' | 'replaced'
  code: '',
  failed: false, // the table was closed in the middle of things, because of a mistake in the program
  closedBy: null, // the host who closed it
  entering: null, // 'create', 'bots' or 'join' while the server is asked
  error: null, // { code, tableCode }: why sitting down didn't work, for errorText()
  state: null, // the latest state message
  turn: null, // my draft, see turn.js; null when it isn't my turn
  order: [], // my rack order
  armed: false, // lay the ready sets when my turn starts
  busy: false, // end or draw sent, waiting for the answer
  turns: [], // what the others did since my last turn, from turnsSince()
  activity: null, // what the one whose turn it is does: a function that gives the words, as in `notices`
  level: null, // how well the bots play, one of LEVELS in words.js, if I play against bots. Then this browser runs the table
  // Online a friend's browser runs the table. At home these never change, but for a game against bots.
  hosting: false, // it is this one
  hostName: null, // whose it is, as far as I know
  waitingForHost: false, // I have a seat, or go back to one, and theirs isn't there
  hostLongGone: false, // and that for a while now. They may have closed the table, and nobody can tell me
  searching: null, // while a table is looked for: 'soon' at first, then 'long'
  listed: false, // that table, or the one I am at, is from the list of open ones: I was given no code
  invited: false, // the code came with the address of the page
};

// How long a friend's page can take to answer before the words on screen change, in ms. Nobody stops looking then.
const FOUND_WITHIN = 12_000;
const BACK_WITHIN = 5000;
const LONG_GONE = 60_000;

const CLOCK_JUMP = 1000; // ms. No clock runs so differently by itself: somebody set it, or the phone put it right

export function createGame() {
  let view = {
    ...HOME,
    line: 'idle',
    offset: 0,
    notices: [], // { id, words(), tone }. What is kept for later is not the text: the language can change until then
    sound: memory.soundOn(),
    online,
    offline: false, // this device has no network. Only watched online, as are the next two
    outdated: null, // 'me' or 'friend': whose page is too old to play with the other's
    unreachable: false, // for a while now nobody can find the table, and I can find none
  };
  const listeners = new Set();
  let asked = null; // the create or join message being answered
  let seat = null; // mine at view.code, { token, proves }; also in memory, but that can be blocked
  let clockSet = 0; // how my device's clock stood to its stopwatch when view.offset was taken
  let fresh = true; // on this connection no state has come yet
  let unsent = false; // the server has not shown my latest moves back yet
  let lastVersion = -1;
  let lastEvent = -1;
  let sitDownAs = null; // { name, listed }, to join with if the seat asked for is gone
  let leaving = false; // until the server has heard it
  let finishing = null; // the end or draw that has no answer yet, with the sets it was pressed for
  let noticeId = 0;
  let busyTimer = null;
  let waitTimer = null;
  let goneTimer = null;

  function show(patch) {
    view = { ...view, ...patch };
    for (const listener of listeners) listener(view);
  }

  /** News waits its turn. A 'no' answers what the player just did, so it goes first and replaces an older one. `words` gives the text. */
  function say(words, tone = 'news') {
    const text = words();
    const refusal = view.notices.filter((n) => n.tone === 'no');
    const news = view.notices.filter((n) => n.tone !== 'no');
    if (!text || (tone === 'no' ? refusal : news).at(-1)?.words() === text) return;
    const notice = { id: ++noticeId, words, tone };
    show({ notices: tone === 'no' ? [notice, ...news] : [...refusal, ...news.slice(-2), notice] });
  }

  function waitForHost() {
    if (view.waitingForHost) return;
    show({ waitingForHost: true });
    goneTimer = setTimeout(() => show({ hostLongGone: true }), LONG_GONE);
  }

  const mySeat = () => seat ?? memory.seats()[view.code] ?? { token: '' };

  const way = createWay({
    onStatus: ({ offline, outdated, unreachable }) => show({ offline, outdated, unreachable }),
    onLost: () => onError({ code: 'REPLACED' }),
  });

  const line = createLine({
    openSocket: () => way.openSocket(asked ? null : mySeat()),
    patient: online,
    hello() {
      fresh = true;
      return asked ?? { t: 'resume', code: view.code, token: mySeat().token };
    },
    onMessage(message) {
      if (message.t === 'state') onState(message);
      else if (message.t === 'joined') onJoined(message);
      else if (message.t === 'error') onError(message);
      else if (message.t === 'pong' && leaving) gone();
      else if (message.t === 'pong' && myClockJumped()) show({ offset: offsetTo(message.now) });
    },
    onChange(status) {
      if (status === 'down' && asked && !online) return refuseEntry('NO_LINE'); // online a friend may still be on their way
      if (status === view.line) return;
      show({ line: status });
      if (status !== 'down' || asked) return;
      if (online && !view.hosting) waitForHost(); // until the next state, or the clock would jump
      else if (view.turn) shortenTurn();
    },
  });

  /** Starts the line to a table, or to a new one if `code` is null. `takeOver`: also if another tab runs it. */
  function reach(code, takeOver = false) {
    const { hosting, level } = view;
    line.stop();
    clearTimeout(waitTimer);
    clearTimeout(goneTimer);
    if (online && !hosting) {
      waitTimer = setTimeout(
        () => (view.searching ? show({ searching: 'long' }) : waitForHost()),
        view.searching ? FOUND_WITHIN : BACK_WITHIN,
      );
    }
    way.to(code, { hosting, takeOver, level }, (error) => {
      if (error) onError({ code: error });
      else line.start();
    });
  }

  function hangUp() {
    line.stop();
    way.close();
    clearTimeout(waitTimer);
    clearTimeout(goneTimer);
    if (online) show({ offline: false, outdated: null, unreachable: false }); // nobody watches that any more
  }

  /** The server now ends this turn after AWAY_TURN at most. The first state after coming back has the real time again. */
  function shortenTurn() {
    const { state, offset } = view;
    const endsAt = Math.min(state.turn.endsAt ?? Infinity, Date.now() + offset + AWAY_TURN);
    show({ state: { ...state, turn: { ...state.turn, endsAt } } });
  }

  // ---- the server's clock ----

  const stopwatch = () => Date.now() - performance.now(); // only changes when somebody sets the clock of this device
  const myClockJumped = () => Math.abs(stopwatch() - clockSet) > CLOCK_JUMP;

  /**
   * What to add to my clock. A message that was held up on the way makes the server's look slow, never fast: believe the
   * highest, unless one of the two clocks was set (`anew`) since then.
   */
  function offsetTo(now, anew = false) {
    const offset = now - Date.now();
    if (!anew && !myClockJumped()) return Math.max(offset, view.offset);
    clockSet = stopwatch();
    return offset;
  }

  // The answer has the server's time.
  setInterval(() => { if (view.place === 'seated' && myClockJumped()) line.ask({ t: 'ping' }); }, 1000);

  // ---- from the server ----

  function onJoined({ code, token, address }) {
    if (leaving) return sayGoodbye();
    asked = null;
    sitDownAs = null;
    seat = { token, proves: way.proves };
    history.replaceState(history.state, '', view.level ? startAddress() : tableAddress(code)); // no code to share with bots
    memory.saveGameHere(view.level ? code : null);
    show({ code, address, error: null });
    saveSeat();
  }

  function saveSeat() {
    const { code, hosting, hostName, level } = view;
    memory.saveSeat(code, { ...seat, hosting, hostName, ...(level && { level }) });
  }

  /** For a page that is loaded again. */
  function keepGame() {
    const { state: { code, round, turn }, order, turns } = view;
    memory.saveGame(code, round, { order, seen: turn && { n: turn.n, turns } });
  }

  function onState(state) {
    if (leaving) return;
    if (!fresh && state.v <= lastVersion) return;
    clearTimeout(waitTimer);
    clearTimeout(goneTimer);
    const before = view.state;
    const sameRound = before?.round === state.round;
    const kept = before ? { order: sameRound ? view.order : [], seen: null } : memory.game(state.code, state.round);
    const order = arrange(kept.order, state.rack);

    let turn = syncTurn(view.turn, state, { reconnected: fresh, unsent });
    const began = turn !== null && !(view.turn?.n === turn.n && view.turn.round === turn.round);
    unsent = unsent && turn !== null && !began && !sameSets(turn.sets, state.draft ?? state.board);
    let send = fresh && unsent;
    if (began && view.armed && sameRound && readyPlan(order, turn.opened).playable) {
      turn = layReady(turn, order);
      send = true;
    }
    const over = before?.phase === 'playing' && state.phase === 'roundOver';
    if (((began && before) || over) && view.sound) chime();
    if (!turn || began) finishing = null;
    const finishAgain = fresh && finishing !== null && sameSets(turn.sets, finishing.board);

    // Another epoch: the server's clock stood still for a while, and is behind by more than before.
    const offset = offsetTo(state.now, fresh || state.epoch !== before?.epoch);
    const first = lastVersion < 0;
    lastVersion = state.v;
    fresh = false;
    const news = state.events.filter((e) => e.n > lastEvent);
    lastEvent = Math.max(lastEvent, ...state.events.map((e) => e.n));
    const hostName = players.get(state, state.host)?.name ?? null;
    const newHost = hostName !== view.hostName;

    show({
      place: 'seated',
      entering: null,
      searching: null,
      waitingForHost: false,
      hostLongGone: false,
      hostName,
      state,
      turn,
      order,
      armed: view.armed && turn === null && sameRound && state.phase === 'playing',
      busy: view.busy && turn !== null && !began,
      turns: turnsSince(view.turns, before, state, kept.seen),
      activity: activityOf(before, state),
      notices: before?.phase === state.phase ? view.notices : [], // old news on a new screen
      offset,
    });
    keepGame();
    if (newHost) saveSeat(); // for the words while I wait for them, also after a reload
    if (finishAgain) sendFinish();
    else if (send) sendDraft();
    if (first) return;
    // My own turn that ran out explains the new tiles in my rack: it is always told, and first.
    const missed = news.findLast((e) => e.kind === 'timeout' && e.playerId === state.you);
    news.filter((e) => e !== missed).slice(-3).forEach((event) => say(() => eventText(event, state)));
    if (missed) say(() => eventText(missed, state), 'no');
  }

  function activityOf(before, state) {
    if (state.phase !== 'playing' || isMyTurn(state)) return null;
    const actor = players.get(state, state.turn.playerId);
    if (!actor) return null;
    if (!actor.connected) return () => t.activity.away(actor.name);
    const sameTurn = before?.turn?.n === state.turn.n && before.round === state.round;
    const old = sameTurn ? before.draft ?? state.board : state.board;
    const now = state.draft ?? state.board;
    if (JSON.stringify(old) !== JSON.stringify(now)) return () => activityText(actor.name, old, now);
    return sameTurn && view.activity && before.turn.playerId === actor.id && players.get(before, actor.id)?.connected
      ? view.activity
      : () => t.activity.turn(actor.name);
  }

  function onError({ code }) {
    if (asked) return refuseEntry(code);
    if (code === 'SEAT_GONE' && sitDownAs) {
      memory.forgetSeat(view.code, seat?.token);
      return askToSit(view.code, sitDownAs.name, sitDownAs.listed);
    }
    if (leaving && ['NO_ROOM', 'SEAT_GONE', 'REMOVED', 'NOT_IN_ROOM', 'HOST_LEFT'].includes(code)) return gone();
    if (code === 'TOO_FAST') return slowDown();
    finishing = null;
    if (code === 'REPLACED') {
      hangUp();
      return show({ place: 'replaced', line: 'idle' });
    }
    if (code === 'HOST_LEFT') return lostSeat({ place: 'closed', code: view.code, closedBy: view.hostName });
    if (code === 'NO_ROOM') return lostSeat({ place: 'closed', code: view.code, level: view.level, failed: !fresh });
    if (code === 'REMOVED') {
      history.replaceState(history.state, '', startAddress()); // that table is closed to me
      return lostSeat({ error: { code } });
    }
    if (code === 'SEAT_GONE' || code === 'NOT_IN_ROOM') return lostSeat({ code: view.code, error: { code } });
    if (code === 'NOT_YOUR_TURN' || code === 'NOT_NOW') return show({ busy: false });
    show({ busy: false });
    say(() => errorText(code), 'no');
  }

  /** The server skipped a message because too many came at once. Send the important ones again later. */
  function slowDown() {
    if (fresh) line.pause(10000);
    else setTimeout(() => (finishing ? sendFinish() : sendDraft()), 1200);
  }

  /** The server said no to a create or join, or could not be reached. */
  function refuseEntry(code) {
    const { code: tableCode, listed } = asked;
    asked = null;
    hangUp();
    const shut = listed || code === 'REMOVED'; // no use in going on with that code, also not after a reload
    if (shut) history.replaceState(history.state, '', startAddress());
    show({ ...HOME, code: shut ? '' : view.code, line: 'idle', error: { code: listed && code === 'NO_ROOM' ? 'NOT_OPEN' : code, tableCode } });
  }

  function lostSeat(patch) {
    memory.forgetSeat(view.code, seat?.token);
    memory.saveGameHere(null);
    seat = null;
    hangUp();
    reset();
    show({ ...HOME, line: 'idle', notices: [], ...patch });
  }

  /** Nobody else can give up this seat, so its token is kept until the pong says that the server has heard it. */
  function sayGoodbye() {
    line.send({ t: 'leave' });
    line.ask({ t: 'ping' });
  }

  function gone() {
    leaving = false;
    lostSeat({});
  }

  function reset() {
    fresh = true;
    lastVersion = -1;
    lastEvent = -1;
    unsent = false;
    finishing = null;
  }

  // ---- to the server ----

  function enter(kind, message, name) {
    memory.saveName(name);
    asked = message;
    reset();
    const { code, listed = false } = message;
    show({ entering: kind, error: null, listed, hosting: kind === 'bots' || (online && !code), level: kind === 'bots' ? 'easy' : null });
    if (online && code) { // it has to be found first. The address keeps a code that was typed, for a reload meanwhile
      history.replaceState(history.state, '', listed ? startAddress() : tableAddress(code));
      show({ code, searching: 'soon' });
    }
    reach(code ?? null);
  }

  /** The id is for this one time: the host's page may go away before it can say that I sit, and then this is sent again. */
  const askToSit = (code, name, listed) => enter('join', {
    t: 'join', code, name, id: secureToken(), visitor: memory.visitorAt(code, secureToken), ...(listed && { listed }),
  }, name);

  function sendDraft() {
    const { turn } = view;
    if (!turn) return;
    unsent = true; // a dead line takes messages too, so only the server's answer counts
    line.ask({ t: 'draft', turn: turn.n, board: turn.sets });
  }

  function sendFinish() {
    if (!line.ask(finishing)) return;
    show({ busy: true });
    clearTimeout(busyTimer);
    busyTimer = setTimeout(() => show({ busy: false }), 4000);
  }

  function setTurn(turn) {
    if (turn === view.turn || view.busy) return false;
    finishing = null;
    show({ turn });
    sendDraft();
    return true;
  }

  function setOrder(order) {
    if (order === view.order) return;
    show({ order, armed: view.armed && readyPlan(order, players.me(view.state).opened).playable });
    keepGame();
  }

  const game = {
    get view() { return view; },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    /** Called once with the code in the page's address, or '': back to a held seat, or the home screen. */
    open(code) {
      const held = code || memory.gameHere();
      if (held && memory.seats()[held]) return game.resume(held);
      show({ ...HOME, code, invited: Boolean(code) });
    },

    create(name) { enter('create', { t: 'create', name }, name); },
    playWithBots(name) { enter('bots', { t: 'create', name }, name); },
    /** At a table where this browser has a seat, that seat. A new one would overwrite its token. `listed`: picked from the list. */
    join(code, name, listed = false) {
      if (!memory.seats()[code]) return askToSit(code, name, listed);
      memory.saveName(name);
      game.resume(code);
      sitDownAs = { name, listed };
    },
    resume(code) {
      const held = memory.seats()[code];
      // The table was on this device, and is closed: from another tab, where I played on.
      if (!held && view.hosting) return lostSeat({ place: 'closed', code, level: view.level });
      const { hosting = false, hostName = null, level: kept = null } = held ?? {};
      const level = kept && (LEVELS.includes(kept) ? kept : 'easy'); // another version of this page may know others
      const takeOver = view.place === 'replaced'; // "Play here instead"
      asked = null;
      sitDownAs = null;
      leaving = false;
      if (code !== view.code) seat = null;
      reset();
      show({ ...HOME, place: 'returning', code, hosting, hostName, level });
      reach(code, takeOver);
    },
    retry() {
      line.retryNow();
      way.retry();
    },
    goHome() {
      asked = null;
      leaving = false; // nobody heard it, so the seat stays mine
      hangUp();
      history.replaceState(history.state, '', startAddress());
      memory.saveGameHere(null);
      show({ ...HOME, code: view.searching && !view.listed ? view.code : '' }); // one letter of it may be wrong
    },
    leave() {
      leaving = true;
      history.replaceState(history.state, '', startAddress());
      show({ place: 'leaving' });
      sayGoodbye();
    },

    start: () => line.ask({ t: 'start' }),
    ready: (ready) => line.ask({ t: 'ready', ready }),
    remove(id) {
      line.send({ t: 'remove', id });
      line.ask({ t: 'ping' }); // a seat that is free already gets no answer
    },
    changeSettings: (settings) => line.ask({ t: 'settings', ...settings }),
    /** How many there are (`count`) or how well they play (`level`). Between games. */
    changeBots(change) {
      way.changeBots(change);
      if (!change.level) return;
      show({ level: change.level });
      saveSeat();
    },

    /** Moves tiles to the table or back. False if the move is not allowed. */
    move(tiles, to) {
      if (!view.turn) return false;
      const moved = setTurn(moveTiles(view.turn, tiles, to));
      if (moved && view.sound) tap();
      return moved;
    },
    lay(tiles) { if (view.turn) setTurn(laySets(view.turn, [tiles])); },
    undo() { if (view.turn) setTurn(undo(view.turn)); },
    putBack() { if (view.turn) setTurn(putBack(view.turn)); },
    sort() { setOrder(nextSort(view.order)); },
    arrange(tiles, index) {
      setOrder(moveInRack(view.order, tiles, index, new Set(view.turn ? playedTiles(view.turn) : [])));
    },
    arm(armed) { show({ armed }); },

    /** The one big button: end the turn, draw or pass. */
    finish() {
      const { turn, busy, state } = view;
      if (!turn || busy) return;
      const action = mainAction(turn, state.poolCount);
      if (!action.enabled) return;
      finishing = { t: action.does === 'end' ? 'end' : 'draw', turn: turn.n, board: turn.sets };
      sendFinish();
    },

    say,
    refuse: (why) => say(() => t.refused[why], 'no'),
    dropNotice: (id) => show({ notices: view.notices.filter((n) => n.id !== id) }),
    setSound(sound) {
      memory.saveSound(sound);
      show({ sound });
    },
    /** 'lv' or 'en'. Only what is on the screen changes, and everything there is drawn again. */
    setLanguage(language) {
      setLanguage(language);
      show({});
    },
  };
  return game;
}
