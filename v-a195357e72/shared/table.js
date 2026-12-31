// What the server and the browser have to agree on about a table, apart from the rules. Both import this file.

export const CODE_LETTERS = 'BCDFGHJKLMNPQRSTVWXZ'; // no vowels, so that a code never spells a word
export const MAX_NAME = 14; // code points, so most emoji count as one
export const CUPS = ['coral', 'sky', 'butter', 'bone', 'mint', 'lilac']; // in the order they are handed out
export const CLOTHS = ['green', 'beet', 'blue', 'tan'];
export const TURN_SECONDS = [30, 60, 120, 0]; // 0: no limit
export const ROUNDS = [1, 2, 3];
export const AWAY_TURN = 20_000; // ms, the longest turn of a player who is away
