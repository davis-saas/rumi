// Checks the shape of what browsers send. Whether a move is allowed is decided by the room.

import { CLOTHS, ROUNDS, TURN_SECONDS } from '../shared/table.js';

const SET_ID = /^[A-Za-z0-9_-]{1,16}$/;
const JOIN_ID = /^[A-Za-z0-9_-]{20,64}$/;
const isText = (value) => typeof value === 'string';
const isSecret = (value) => value === undefined || (isText(value) && JOIN_ID.test(value));

/** Returns a clean copy of a table, without empty sets, or null if it is malformed. */
export function readBoard(board) {
  if (!Array.isArray(board)) return null;
  const ids = new Set();
  const sets = [];
  for (const set of board) {
    if (set === null || typeof set !== 'object') return null;
    const { id, tiles } = set;
    if (!isText(id) || !SET_ID.test(id) || ids.has(id)) return null;
    if (!Array.isArray(tiles) || !tiles.every(isText)) return null;
    ids.add(id);
    if (tiles.length > 0) sets.push({ id, tiles });
  }
  return sets;
}

function readTurnWithBoard({ turn, board }) {
  const sets = readBoard(board);
  return Number.isInteger(turn) && sets ? { turn, board: sets } : null;
}

function readSettings({ turnSeconds, rounds, cloth, open }) {
  if ([turnSeconds, rounds, cloth, open].every((value) => value === undefined)) return null;
  if (turnSeconds !== undefined && !TURN_SECONDS.includes(turnSeconds)) return null;
  if (rounds !== undefined && !ROUNDS.includes(rounds)) return null;
  if (cloth !== undefined && !CLOTHS.includes(cloth)) return null;
  if (open !== undefined && typeof open !== 'boolean') return null;
  return { turnSeconds, rounds, cloth, open };
}

const nothing = () => ({});

// A Map, so that types such as "constructor" find nothing.
const READERS = new Map(Object.entries({
  create: ({ name }) => (isText(name) ? { name } : null),
  join: ({ code, name, id, visitor, listed = false }) => (isText(code) && isText(name) && [id, visitor].every(isSecret) && typeof listed === 'boolean'
    ? { code, name, id, visitor, listed } : null),
  resume: ({ code, token }) => (isText(code) && isText(token) ? { code, token } : null),
  settings: readSettings,
  start: nothing,
  ready: ({ ready }) => (typeof ready === 'boolean' ? { ready } : null),
  draft: readTurnWithBoard,
  end: readTurnWithBoard,
  draw: ({ turn }) => (Number.isInteger(turn) ? { turn } : null),
  leave: nothing,
  remove: ({ id }) => (isText(id) ? { id } : null),
  ping: nothing,
}));

/** Parses one text message. Returns { t, ...known fields }, or null if it makes no sense. */
export function readMessage(text) {
  let message;
  try {
    message = JSON.parse(text);
  } catch {
    return null;
  }
  if (message === null || typeof message !== 'object') return null;
  const body = READERS.get(message.t)?.(message);
  return body ? { t: message.t, ...body } : null;
}
