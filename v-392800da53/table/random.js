// Secure numbers from `crypto`, which Node and browsers both have.

const RANGE = 2 ** 32; // what one roll of 32 bits can give

/** A whole number from 0 to max - 1. Rolls above the last full multiple of `max` don't count, or low numbers would come up more. */
export function secureInt(max) {
  const fair = RANGE - (RANGE % max);
  const roll = new Uint32Array(1);
  do crypto.getRandomValues(roll); while (roll[0] >= fair);
  return roll[0] % max;
}

/** A seat's secret: 192 random bits, in letters that are safe in an address. */
export function secureToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_');
}

/** A shuffled copy (Fisher-Yates). randomInt(n) must return an integer from 0 to n - 1. */
export function shuffled(items, nextInt) {
  const out = items.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = nextInt(i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Looks at every letter, also after a wrong one: how long it takes must not tell how much of a guess was right. */
export function sameToken(token, guess) {
  let differs = token.length ^ guess.length;
  for (let i = 0; i < token.length; i++) differs |= token.charCodeAt(i) ^ guess.charCodeAt(i);
  return differs === 0;
}
