import { analyzeSet, buildDeck, checkTiles, parseTile, scoreRound, validateTurn, PENALTY_DRAW, RACK_SIZE } from '../shared/rules.js';

const tilesOf = (board) => board.map((set) => set.tiles);
const sameBoard = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** Everyone draws a number, highest starts, ties draw again. Returns { playerId, num }. */
function drawStarter(playerIds, deck) {
  const numbers = deck.map((id) => parseTile(id).num).filter((num) => num !== null);
  let tied = playerIds;
  let highest = 0;
  while (tied.length > 1 && numbers.length >= tied.length) {
    const drawn = numbers.splice(0, tied.length);
    const top = Math.max(...drawn);
    highest ||= top; // a second draw only settles who of the highest it is
    tied = tied.filter((_, i) => drawn[i] === top);
  }
  return { playerId: tied[0], num: highest };
}

/**
 * The tiles of one round: pool, racks, table, and whose turn it is.
 * It knows nothing about time, connections or scores. Tiles in a draft still count as being on the rack.
 */
export class Round {
  /** `shuffle` returns a shuffled copy. The rest is what save() gives; deal() makes a new round. */
  constructor(shuffle, { order, currentId, racks, pool, board = [], draft = null, drew = [], laid = [], laidBy = null, opened = [], passed = [] }) {
    this.shuffle = shuffle;
    this.order = order;
    this.currentId = currentId;
    this.racks = new Map(racks);
    this.pool = pool; // drawn from the front
    this.board = board;
    this.draft = draft;
    this.drew = new Map(drew); // id -> the tiles of their latest draw
    this.laid = laid; // the tiles the last finished turn put on the table
    this.laidBy = laidBy;
    this.opened = new Set(opened); // ids that have made their first move
    this.passed = new Set(passed); // ids that passed since the last tile moved
  }

  /** `playerIds` are in join order. Returns { round, starter }: who begins, and the number that decided it. */
  static deal({ playerIds, shuffle }) {
    const deck = buildDeck(playerIds.length);
    const starter = drawStarter(playerIds, shuffle(deck));
    const first = playerIds.indexOf(starter.playerId);
    const tiles = shuffle(deck);
    const round = new Round(shuffle, {
      order: [...playerIds.slice(first), ...playerIds.slice(0, first)],
      currentId: starter.playerId,
      racks: playerIds.map((id) => [id, tiles.splice(0, RACK_SIZE)]),
      pool: tiles,
    });
    return { round, starter };
  }

  /** What the constructor needs to go on from here, as plain JSON. */
  save() {
    const { order, currentId, racks, pool, board, draft, drew, laid, laidBy, opened, passed } = this;
    return { order, currentId, racks: [...racks], pool, board, draft, drew: [...drew], laid, laidBy, opened: [...opened], passed: [...passed] };
  }

  /** How many tiles others can see this player holding. */
  tileCount(id) {
    const rack = this.racks.get(id) ?? [];
    if (id !== this.currentId || !this.draft) return rack.length;
    const onTable = new Set(tilesOf(this.draft).flat());
    return rack.filter((tile) => !onTable.has(tile)).length;
  }

  /** Keeps the table the current player is building, if it is made of the right tiles. Returns null or the reason. */
  setDraft(board) {
    const tiles = checkTiles({ before: tilesOf(this.board), after: tilesOf(board), rack: this.racks.get(this.currentId) });
    if (!tiles.ok) return tiles.reason;
    this.draft = sameBoard(board, this.board) ? null : board;
    return null;
  }

  /** What the rules say about ending the turn with this table: the verdict of validateTurn. */
  #judge(board) {
    const id = this.currentId;
    return validateTurn({ before: tilesOf(this.board), after: tilesOf(board), rack: this.racks.get(id), opened: this.opened.has(id) });
  }

  /** What becomes of this table if time runs out now: 2 it is played, 1 nothing was moved, 0 caught in the middle of a move. */
  outcome(board = this.draft ?? this.board) {
    const { ok, played } = this.#judge(board);
    if (ok) return 2;
    return played.length === 0 && tilesOf(board).every((ids) => analyzeSet(ids)) ? 1 : 0;
  }

  /** Makes this the new table if the rules allow it. Returns the verdict of validateTurn, plus `first`. */
  play(board) {
    const id = this.currentId;
    const rack = this.racks.get(id);
    const first = !this.opened.has(id);
    const verdict = this.#judge(board);
    if (!verdict.ok) return verdict;
    const played = new Set(verdict.played);
    this.racks.set(id, rack.filter((tile) => !played.has(tile)));
    this.board = board;
    this.draft = null;
    this.drew.set(id, []);
    this.laid = verdict.played;
    this.laidBy = id;
    this.opened.add(id);
    this.passed.clear();
    return { ...verdict, first };
  }

  /** The current player takes tiles and drops any draft. Returns how many there were to take; 0 is a pass. */
  draw(count = 1) {
    const id = this.currentId;
    const taken = this.pool.splice(0, count);
    this.racks.set(id, [...this.racks.get(id), ...taken]);
    this.drew.set(id, taken);
    this.laid = [];
    this.laidBy = null;
    this.draft = null;
    if (taken.length > 0) this.passed.clear();
    else this.passed.add(id);
    return taken.length;
  }

  /**
   * Time is up: play the draft if it stands, otherwise draw. Being caught in the middle of a move, with a set in
   * pieces or tiles down that can't stay, costs the penalty. Returns { outcome, count } for the event.
   */
  timeOut() {
    const outcome = this.outcome();
    if (outcome === 2) return { outcome: 'played', count: this.play(this.draft).played.length };
    if (outcome === 0) return { outcome: 'reverted', count: this.draw(PENALTY_DRAW) };
    const count = this.draw();
    return { outcome: count > 0 ? 'drew' : 'passed', count };
  }

  /** Whether the round ends if the current player passes: the pool is empty and everybody else has passed. */
  get lastPass() {
    return this.pool.length === 0 && this.order.every((id) => id === this.currentId || this.passed.has(id));
  }

  /** Once the current player has moved: 'out', 'stuck', or null if the round goes on. */
  get endReason() {
    if (this.racks.get(this.currentId).length === 0) return 'out';
    return this.pool.length === 0 && this.order.every((id) => this.passed.has(id)) ? 'stuck' : null;
  }

  nextTurn() {
    this.currentId = this.order[(this.order.indexOf(this.currentId) + 1) % this.order.length];
  }

  /** Someone leaves: their tiles go back into the pool, and the turn passes on if it was theirs. */
  remove(id) {
    if (id === this.currentId) {
      this.draft = null;
      this.nextTurn();
    }
    this.order = this.order.filter((other) => other !== id);
    this.pool = this.shuffle([...this.pool, ...this.racks.get(id)]);
    this.racks.delete(id);
  }

  /** { winnerId, deltas } */
  score() {
    return scoreRound({ racks: Object.fromEntries(this.racks), order: this.order });
  }
}
